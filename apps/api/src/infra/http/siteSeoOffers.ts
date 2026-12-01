// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { lowestPriceCents } from '@/shared/booking/packageBookingRules';

import type { SiteBootstrap } from './siteBootstrap';

export type SiteOffer = {
  readonly id: string;
  readonly name: string;
  readonly category: 'lodging' | 'event';
  readonly description: string;
  readonly includes: string;
  readonly capacity: string;
  // Lowest price a guest can pay; null = on request.
  readonly priceCents: number | null;
  readonly photoUrl: string | null;
};

export const RESTAURANT_OFFER_ID = 'restaurante';

export function toAbsoluteUrl(params: { readonly url: string; readonly publicBaseUrl: string }): string {
  return params.url.startsWith('/') ? `${params.publicBaseUrl}${params.url}` : params.url;
}

// The offers the company sells: the showcase when it loaded, else the lighter list the site payload carries.
export function collectSiteOffers(bootstrap: SiteBootstrap): readonly SiteOffer[] {
  const { showcase, site } = bootstrap;
  if (showcase) {
    return showcase.packages.map((pack): SiteOffer => ({
      id: pack.id, name: pack.name, category: pack.category === 'event' ? 'event' : 'lodging', description: pack.description, includes: pack.includes, capacity: pack.capacity,
      priceCents: (pack.details ? lowestPriceCents({ pricing: pack.details.pricing, basePriceCents: pack.priceCents }) : pack.priceCents) ?? null, photoUrl: pack.photoUrl,
    }));
  }
  const fromSite = (category: SiteOffer['category']) => (site.packages[category === 'event' ? 'event' : 'lodging']).map((pack): SiteOffer => ({
    id: pack.id, name: pack.name, category, description: '', includes: pack.includes, capacity: pack.capacity, priceCents: pack.priceCents ?? null, photoUrl: null,
  }));
  return [...fromSite('lodging'), ...fromSite('event')];
}

export function hasMenu(bootstrap: SiteBootstrap): boolean {
  return (bootstrap.showcase?.menu.sections.length ?? 0) > 0;
}

export function hasRestaurant(bootstrap: SiteBootstrap): boolean {
  const { restaurant } = bootstrap.site;
  return hasMenu(bootstrap) || restaurant.title !== '' || restaurant.summary !== '';
}

// "Gramado, RS" from the labels the company filled; empty when it filled none.
export function placeLabel(site: SiteBootstrap['site']): string {
  return [site.cityLabel, site.regionLabel].map((part) => part.trim()).filter((part) => part !== '').join(', ');
}
