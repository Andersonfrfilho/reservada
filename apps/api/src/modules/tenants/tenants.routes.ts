// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import type { AppEnvironment } from '@/config/environment';
import type { SiteSettings } from '@/infra/database/schema';
import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import type { PackagesService } from '@/modules/catalog/packages.service';
import { buildBrandUrls } from '@/modules/media/brand.service';
import { buildSitePhotos } from '@/modules/media/sitePhotos.service';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';
import { ValidationError } from '@/shared/errors/AppError';

import { normalizeSiteLocation } from './shared/siteLocation';
import { activeAnnouncement, type TenantsService } from './tenants.service';

const TAG = 'Configurações';
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const PUBLIC_SITE_CACHE_SECONDS = 60;

const optionalUrl = z.string().trim().max(300).refine((value) => value === '' || /^https?:\/\//.test(value), 'Use um link começando com https://')
  .transform((value) => value || undefined).optional();

const locationSchema = z.object({
  mapsUrl: z.string().trim().max(500).default(''),
  latitude: z.number().finite().nullable().default(null),
  longitude: z.number().finite().nullable().default(null),
}).transform((value, context) => {
  const result = normalizeSiteLocation(value);
  if (result.isValid) return result.location;
  context.addIssue({ code: 'custom', message: result.message });
  return z.NEVER;
});

const shortTextList = (maximumItems: number, maximumLength: number) => z.array(z.string().trim().min(1).max(maximumLength)).max(maximumItems).default([]);

export const restaurantSchema = z.object({
  title: z.string().trim().max(80).default(''),
  headline: z.string().trim().max(120).default(''),
  summary: z.string().trim().max(400).default(''),
  hours: shortTextList(6, 120),
  highlights: shortTextList(6, 40),
  amenities: shortTextList(8, 80),
  openToVisitors: z.boolean().default(false),
});

export const siteValuesSchema = z.array(z.object({
  icon: z.string().trim().regex(/^[a-z0-9-]{0,30}$/, 'Nome de ícone inválido').transform((value) => value || undefined).optional(),
  title: z.string().trim().min(1).max(60),
  text: z.string().trim().min(1).max(200),
})).max(6).default([]);

export const heroHighlightsSchema = z.array(z.object({
  icon: z.string().trim().regex(/^[a-z0-9-]{0,30}$/, 'Nome de ícone inválido').transform((value) => value || undefined).optional(),
  label: z.string().trim().min(1).max(60),
})).max(6).default([]);

export const staySchema = z.object({
  checkIn: z.string().trim().max(40).default(''),
  checkOut: z.string().trim().max(40).default(''),
  breakfast: z.string().trim().max(120).default(''),
});

export const eventSpaceSchema = z.object({ hours: z.string().trim().max(160).default('') });

export const siteSettingsSchema = z.object({
  restaurant: restaurantSchema.optional(),
  values: siteValuesSchema,
  heroHighlights: heroHighlightsSchema,
  stay: staySchema.optional(),
  eventSpace: eventSpaceSchema.optional(),
  tagline: z.string().trim().max(160).default(''),
  cityLabel: z.string().trim().max(80).default(''),
  regionLabel: z.string().trim().max(80).default(''),
  socialLinks: z.object({
    instagram: optionalUrl,
    facebook: optionalUrl,
    tiktok: optionalUrl,
    youtube: optionalUrl,
    whatsapp: z.string().trim().max(300).transform((value) => value || undefined).optional(),
  }),
  metaPixelId: z.string().trim().regex(/^\d{0,20}$/, 'O ID do Pixel tem só números').default(''),
  googleTagId: z.string().trim().regex(/^(|G-[A-Z0-9]{4,20}|AW-\d{4,20}|GT-[A-Z0-9]{4,20})$/, 'Use o ID no formato G-XXXXXXX').default(''),
  announcement: z.object({
    isEnabled: z.boolean(),
    title: z.string().trim().max(120),
    message: z.string().trim().max(600),
    discountText: z.string().trim().max(80),
    conditions: z.string().trim().max(800),
    buttonLabel: z.string().trim().max(40),
    buttonUrl: z.string().trim().max(300).refine((value) => value === '' || /^https?:\/\//.test(value), 'Use um link começando com https://'),
    startsOn: z.string().regex(DATE_PATTERN, 'Data inválida').or(z.literal('')),
    endsOn: z.string().regex(DATE_PATTERN, 'Data inválida').or(z.literal('')),
  }).refine((value) => !value.isEnabled || value.title.length > 0, { message: 'Informe o título do aviso', path: ['title'] })
    .refine((value) => !value.startsOn || !value.endsOn || value.startsOn <= value.endsOn, { message: 'O fim precisa ser depois do início', path: ['endsOn'] }),
  location: locationSchema.optional(),
});

// Blocks the company did not fill come out empty, so the site can hide them.
function publicPresentation(settings: SiteSettings): Pick<Required<SiteSettings>, 'restaurant' | 'values' | 'heroHighlights' | 'stay' | 'eventSpace'> {
  return {
    restaurant: settings.restaurant ?? restaurantSchema.parse({}),
    values: settings.values ?? [],
    heroHighlights: settings.heroHighlights ?? [],
    stay: settings.stay ?? staySchema.parse({}),
    eventSpace: settings.eventSpace ?? eventSpaceSchema.parse({}),
  };
}

const businessHoursSchema = z.object({
  entries: z.array(z.object({
    weekday: z.number().int().min(0).max(6),
    opensAt: z.string().regex(TIME_PATTERN, 'Horário inválido'),
    closesAt: z.string().regex(TIME_PATTERN, 'Horário inválido'),
  }).refine((entry) => entry.opensAt < entry.closesAt, { message: 'O fechamento precisa ser depois da abertura' })).max(7),
});

export type TenantsRoutesDependencies = {
  readonly tenantsService: TenantsService;
  readonly packagesService: PackagesService;
  readonly defaultTenantSlug: string;
  readonly appEnvironment: AppEnvironment;
  readonly siteBasePath: string;
  readonly publicBaseUrl: string;
};

export function buildTenantsRoutes({ tenantsService, packagesService, defaultTenantSlug, appEnvironment, siteBasePath, publicBaseUrl }: TenantsRoutesDependencies): RouteDefinition[] {
  const permission = PERMISSION.SETTINGS_MANAGE;
  const publicEnvironment = appEnvironment === 'staging' || appEnvironment === 'production' ? appEnvironment : 'development';
  return [
    defineRoute({
      method: 'GET', path: '/v1/public/site-config', auth: ROUTE_AUTH.PUBLIC, tag: 'Público', summary: 'Qual empresa este deploy atende e em que ambiente',
      handler: async () => ({ response: new Response(JSON.stringify({ data: { tenantSlug: defaultTenantSlug, environment: publicEnvironment, basePath: siteBasePath, publicBaseUrl: publicBaseUrl.replace(/\/$/, '') } }), { headers: {
        'content-type': 'application/json; charset=utf-8',
        'access-control-allow-origin': '*',
        'cache-control': `public, max-age=${PUBLIC_SITE_CACHE_SECONDS}`,
      } }) }),
    }),
    defineRoute({
      method: 'GET', path: '/v1/settings/business-hours', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Horário de atendimento',
      handler: async (context) => ({ data: { entries: await tenantsService.getBusinessHours(actorOf(context).tenantId) } }),
    }),
    defineRoute({
      method: 'PUT', path: '/v1/settings/business-hours', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Alterar horário de atendimento',
      bodySchema: businessHoursSchema,
      handler: async (context) => {
        const weekdays = context.body.entries.map((entry) => entry.weekday);
        if (new Set(weekdays).size !== weekdays.length) throw new ValidationError('Cada dia da semana aparece uma vez só');
        return { data: { entries: await tenantsService.updateBusinessHours({ ...actorOf(context), entries: context.body.entries }) } };
      },
    }),
    defineRoute({
      method: 'GET', path: '/v1/settings/site', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Redes, Pixel, Google e aviso',
      handler: async (context) => ({ data: await tenantsService.getSiteSettings(actorOf(context).tenantId) }),
    }),
    defineRoute({
      method: 'PUT', path: '/v1/settings/site', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Alterar redes, Pixel, Google e aviso',
      bodySchema: siteSettingsSchema,
      handler: async (context) => ({ data: await tenantsService.updateSiteSettings({ ...actorOf(context), settings: context.body }) }),
    }),
    defineRoute({
      method: 'GET', path: '/v1/public/:slug/site', auth: ROUTE_AUTH.PUBLIC, tag: 'Público', summary: 'Configuração pública do site',
      handler: async (context) => {
        const tenant = await tenantsService.findBySlug(context.params['slug'] ?? '');
        const active = await packagesService.list({ tenantId: tenant.id, onlyActive: true });
        const toPublic = (category: 'lodging' | 'event') => active.filter((item) => item.category === category).map((item) => ({
          id: item.id, name: item.name, priceCents: item.priceCents, priceNote: item.priceNote, includes: item.includes, capacity: item.capacity,
        }));
        const { socialLinks, metaPixelId, googleTagId, location, tagline = '', cityLabel = '', regionLabel = '' } = tenant.siteSettings;
        const presentation = publicPresentation(tenant.siteSettings);
        const body = JSON.stringify({ data: {
          name: tenant.name, tagline, cityLabel, regionLabel, ...presentation, brand: buildBrandUrls({ slug: tenant.slug, brand: tenant.siteSettings.brand }), socialLinks, metaPixelId, googleTagId,
          photos: Object.fromEntries(Object.entries(buildSitePhotos({ slug: tenant.slug, settings: tenant.siteSettings })).map(([kind, photos]) => [kind, photos.map((photo) => photo.url)])),
          location: location === undefined ? null : { latitude: location.latitude ?? null, longitude: location.longitude ?? null, routeUrl: location.routeUrl },
          announcement: activeAnnouncement({ tenant, now: new Date() }),
          packages: { lodging: toPublic('lodging'), event: toPublic('event') },
        } });
        return { response: new Response(body, { headers: {
          'content-type': 'application/json; charset=utf-8',
          'access-control-allow-origin': '*',
          'cache-control': `public, max-age=${PUBLIC_SITE_CACHE_SECONDS}`,
        } }) };
      },
    }),
  ];
}
