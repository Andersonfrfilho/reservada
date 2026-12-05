// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { availableItems } from '@/modules/whatsapp/flows/flowContext';
import { isValidIsoDate } from '@/shared/time/dates';
import type { Tenant, TenantsService } from '@/modules/tenants/tenants.service';
import { lookupForRequest, translateList, translateMenuSections, type TranslationSource } from '@/modules/translations/publicTranslations';
import { PORTUGUESE_LOOKUP, type TranslationLookup } from '@/modules/translations/translations.service';

import type { AddonView } from '@/shared/booking/addons';

import type { AddonsService } from './addons.service';
import type { BookableResourcesService } from './bookableResources.service';
import type { MenuItemView, MenuItemsService } from './menuItems.service';
import type { PackageView, PackagesService } from './packages.service';

const SHOWCASE_CACHE_SECONDS = 60;

export type ShowcaseRoutesDependencies = {
  readonly tenantsService: TenantsService;
  readonly packagesService: PackagesService;
  readonly addonsService: AddonsService;
  readonly menuItemsService: MenuItemsService;
  readonly resourcesService: BookableResourcesService;
  readonly translations?: TranslationSource | undefined;
};

// `details` = booking rules, prices and content (spec 006); `holdsCheckoutDay` tells the calendar the departure day is held too.
export type ShowcasePackage = Pick<PackageView, 'id' | 'category' | 'name' | 'description' | 'priceCents' | 'priceNote' | 'includes' | 'capacity' | 'notes' | 'amenities' | 'photoUrl' | 'details'> & {
  readonly holdsCheckoutDay: boolean;
};
export type ShowcaseMenuItem = Pick<MenuItemView, 'id' | 'name' | 'description' | 'priceCents' | 'photoUrl' | 'minimumAge' | 'audience' | 'accompaniments' | 'includedSides' | 'isSoldWithDish' | 'serves'>;
export type ShowcaseMenuSection = { readonly name: string; readonly items: ShowcaseMenuItem[] };

// Public showcase of the site (landing, products and detail pages): active packages and available dishes, read from
// the catalog-module. Explicit projection: positions, pause flags and anything internal stay on the server.
export function buildShowcaseRoutes(dependencies: ShowcaseRoutesDependencies): RouteDefinition[] {
  return [defineRoute({
    method: 'GET', path: '/v1/public/:slug/menu', auth: ROUTE_AUTH.PUBLIC, tag: 'Público', summary: 'Pratos servidos num dia e horário',
    querySchema: z.object({ date: z.string().refine(isValidIsoDate).optional(), time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional() }),
    handler: async (context) => {
      const tenant = await dependencies.tenantsService.findBySlug(context.params['slug'] ?? '');
      const items = await dependencies.menuItemsService.list({ tenantId: tenant.id, onlyAvailable: true });
      const { date, time } = context.query;
      const lookup = await lookupForRequest({ translations: dependencies.translations, tenantId: tenant.id, url: context.url });
      return { data: { sections: translateMenuSections({ lookup, sections: groupMenu(availableItems({ items, ...(date ? { date } : {}), ...(time ? { time } : {}) })) }) } };
    },
  }), defineRoute({
    method: 'GET', path: '/v1/public/:slug/showcase', auth: ROUTE_AUTH.PUBLIC, tag: 'Público', summary: 'Vitrine pública: pacotes e cardápio',
    handler: async (context) => {
      const tenant = await dependencies.tenantsService.findBySlug(context.params['slug'] ?? '');
      const lookup = await lookupForRequest({ translations: dependencies.translations, tenantId: tenant.id, url: context.url });
      const body = JSON.stringify({ data: await buildShowcasePayload({ tenant, dependencies, lookup }) });
      return { response: new Response(body, { headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': `public, max-age=${SHOWCASE_CACHE_SECONDS}`,
      } }) };
    },
  })];
}

// Single source of GET /v1/public/:slug/showcase; the static handler writes the same object into the site's first byte.
export async function buildShowcasePayload(params: { readonly tenant: Tenant; readonly dependencies: ShowcaseRoutesDependencies; readonly lookup?: TranslationLookup }) {
  const { tenant, dependencies } = params;
  const lookup = params.lookup ?? PORTUGUESE_LOOKUP;
  const [packages, addons, menuItems, links] = await Promise.all([
    dependencies.packagesService.list({ tenantId: tenant.id, onlyActive: true }),
    dependencies.addonsService.list({ tenantId: tenant.id, onlyActive: true }),
    dependencies.menuItemsService.list({ tenantId: tenant.id, onlyAvailable: true }),
    dependencies.resourcesService.linksByPackage(tenant.id),
  ]);
  const showcasePackages = packages.map((item) => toShowcasePackage({ item, holdsCheckoutDay: links.get(item.id)?.holdsCheckoutDay ?? false }));
  return {
    packages: translateList({ lookup, entityType: 'package', items: showcasePackages }),
    addons: translateList({ lookup, entityType: 'addon', items: addons.map(toShowcaseAddon) }),
    menu: { sections: translateMenuSections({ lookup, sections: groupMenu(menuItems) }) },
  };
}

// Explicit projection: the pause flag stays on the server.
export type ShowcaseAddon = Omit<AddonView, 'isPaused'>;

function toShowcaseAddon({ isPaused: _isPaused, ...addon }: AddonView): ShowcaseAddon {
  return addon;
}

function toShowcasePackage(params: { readonly item: PackageView; readonly holdsCheckoutDay: boolean }): ShowcasePackage {
  const { item } = params;
  return {
    id: item.id, category: item.category, name: item.name, description: item.description, priceCents: item.priceCents,
    priceNote: item.priceNote, includes: item.includes, capacity: item.capacity, notes: item.notes, amenities: item.amenities, photoUrl: item.photoUrl,
    details: item.details, holdsCheckoutDay: params.holdsCheckoutDay,
  };
}

function groupMenu(items: readonly MenuItemView[]): ShowcaseMenuSection[] {
  const sections = new Map<string, ShowcaseMenuItem[]>();
  for (const item of items) {
    const section = sections.get(item.category) ?? [];
    section.push({ id: item.id, name: item.name, description: item.description, priceCents: item.priceCents, photoUrl: item.photoUrl, minimumAge: item.minimumAge, audience: item.audience, accompaniments: item.accompaniments, includedSides: item.includedSides, isSoldWithDish: item.isSoldWithDish, serves: item.serves });
    sections.set(item.category, section);
  }
  return [...sections].map(([name, sectionItems]) => ({ name, items: sectionItems }));
}
