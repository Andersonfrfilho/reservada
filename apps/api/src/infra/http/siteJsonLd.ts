// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { buildLocalePath, type SiteLocale } from '@/shared/i18n/siteLocales';

import type { SiteBootstrap } from './siteBootstrap';
import type { SitePage } from './siteSeo';
import { collectSiteOffers, hasMenu, hasRestaurant, toAbsoluteUrl } from './siteSeoOffers';

const SCHEMA_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
const IMAGE_LIMIT = 6;
const BRAZIL_COUNTRY_CODE = '55';

type JsonObject = Record<string, unknown>;

function digitsOf(value: string): string {
  return value.replace(/\D/g, '');
}

// Brazilian numbers are stored without the country code; anything that already carries it is kept.
function toInternationalPhone(raw: string): string | undefined {
  const digits = digitsOf(raw);
  if (digits.length < 10) return undefined;
  if (digits.length <= 11) return `+${BRAZIL_COUNTRY_CODE}${digits}`;
  return `+${digits}`;
}

function telephoneOf(bootstrap: SiteBootstrap): string | undefined {
  const fromProfile = toInternationalPhone(bootstrap.company?.phone ?? '');
  return fromProfile ?? toInternationalPhone(bootstrap.site.socialLinks.whatsapp ?? '');
}

function formatPostalCode(raw: string): string {
  const digits = digitsOf(raw);
  return digits.length === 8 ? `${digits.slice(0, 5)}-${digits.slice(5)}` : digits;
}

function addressOf(bootstrap: SiteBootstrap): JsonObject | undefined {
  const address = bootstrap.company?.address;
  if (address === undefined) return undefined;
  const street = [[address.street, address.streetNumber].filter(Boolean).join(', '), address.district].filter(Boolean).join(' - ');
  const fields = { streetAddress: street, addressLocality: address.city, addressRegion: address.state, postalCode: formatPostalCode(address.postalCode) };
  const filled = Object.entries(fields).filter(([, value]) => value !== '');
  return filled.length === 0 ? undefined : { '@type': 'PostalAddress', ...Object.fromEntries(filled), addressCountry: 'BR' };
}

function openingHoursOf(site: SiteBootstrap['site']): JsonObject[] {
  return site.businessHours.map((entry) => ({ '@type': 'OpeningHoursSpecification', dayOfWeek: SCHEMA_DAYS[entry.weekday], opens: entry.opensAt, closes: entry.closesAt }))
    .filter((entry) => entry.dayOfWeek !== undefined);
}

function formatAmount(cents: number): string {
  return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(cents / 100);
}

// "R$ 300–900" from real prices only; undefined when there is none.
export function priceRangeOf(prices: readonly (number | null)[]): string | undefined {
  const known = prices.filter((price): price is number => price !== null && price > 0);
  if (known.length === 0) return undefined;
  const low = Math.min(...known);
  const high = Math.max(...known);
  return low === high ? `R$ ${formatAmount(low)}` : `R$ ${formatAmount(low)}–${formatAmount(high)}`;
}

function sameAsOf(site: SiteBootstrap['site']): string[] {
  const { whatsapp: _whatsapp, ...links } = site.socialLinks;
  return Object.values(links).filter((link): link is string => typeof link === 'string' && /^https?:\/\//.test(link));
}

function imagesOf(bootstrap: SiteBootstrap): string[] {
  const { site, config } = bootstrap;
  return [...(site.photos['hero'] ?? []), ...(site.photos['gallery'] ?? [])].slice(0, IMAGE_LIMIT).map((url) => toAbsoluteUrl({ url, publicBaseUrl: config.publicBaseUrl }));
}

function commonFields(params: { readonly bootstrap: SiteBootstrap; readonly locale: SiteLocale }): JsonObject {
  const { bootstrap, locale } = params;
  const { site, config } = bootstrap;
  const { location } = site;
  const images = imagesOf(bootstrap);
  const logo = site.brand.logoUrl;
  const fields: JsonObject = {
    name: site.name,
    url: toAbsoluteUrl({ url: buildLocalePath({ basePath: config.basePath, locale, path: '/' }), publicBaseUrl: config.publicBaseUrl }),
    ...(site.tagline === '' ? {} : { description: site.tagline }),
    ...(images.length === 0 ? {} : { image: images }),
    ...(typeof logo !== 'string' ? {} : { logo: toAbsoluteUrl({ url: logo, publicBaseUrl: config.publicBaseUrl }) }),
    ...(telephoneOf(bootstrap) === undefined ? {} : { telephone: telephoneOf(bootstrap) }),
    ...(addressOf(bootstrap) === undefined ? {} : { address: addressOf(bootstrap) }),
    ...(location !== null && location.latitude !== null && location.longitude !== null ? { geo: { '@type': 'GeoCoordinates', latitude: location.latitude, longitude: location.longitude } } : {}),
    ...(openingHoursOf(site).length === 0 ? {} : { openingHoursSpecification: openingHoursOf(site) }),
    ...(sameAsOf(site).length === 0 ? {} : { sameAs: sameAsOf(site) }),
  };
  return fields;
}

type JsonLdParams = { readonly bootstrap: SiteBootstrap; readonly locale: SiteLocale; readonly page?: SitePage };

// A segment page is a venue for that audience: EventVenue when it lists events (or nothing that lodges), LodgingBusiness when it lists lodging,
// priced from its lodging offers only.
function segmentNodes(params: JsonLdParams & { readonly page: SitePage }): JsonObject[] {
  const { bootstrap, locale, page } = params;
  const url = toAbsoluteUrl({ url: buildLocalePath({ basePath: bootstrap.config.basePath, locale, path: page.canonicalPath }), publicBaseUrl: bootstrap.config.publicBaseUrl });
  const common = { ...commonFields(params), url, ...(page.description === '' ? {} : { description: page.description }) };
  const lodging = page.offers.filter((offer) => offer.category === 'lodging');
  const nodes: JsonObject[] = [];
  if (lodging.length === 0 || page.offers.some((offer) => offer.category === 'event')) nodes.push({ '@type': 'EventVenue', ...common });
  if (lodging.length > 0) {
    const range = priceRangeOf(lodging.map((offer) => offer.priceCents));
    nodes.push({ '@type': 'LodgingBusiness', ...common, ...(range === undefined ? {} : { priceRange: range }) });
  }
  return nodes;
}

function nodesOf(params: JsonLdParams): JsonObject[] {
  const { bootstrap, locale } = params;
  if (params.page?.kind === 'segment') return segmentNodes({ ...params, page: params.page });
  const common = commonFields(params);
  const offers = collectSiteOffers(bootstrap);
  const lodgingPrices = offers.map((offer) => offer.priceCents);
  const menuPrices = (bootstrap.showcase?.menu.sections ?? []).flatMap((section) => section.items.map((item) => item.priceCents));
  const lodgingRange = priceRangeOf(lodgingPrices);
  const menuRange = priceRangeOf(menuPrices);
  const nodes: JsonObject[] = [];
  if (offers.some((offer) => offer.category === 'lodging')) {
    nodes.push({ '@type': 'LodgingBusiness', ...common, ...(lodgingRange === undefined ? {} : { priceRange: lodgingRange }) });
  }
  if (hasRestaurant(bootstrap)) {
    const menuUrl = hasMenu(bootstrap) ? { hasMenu: toAbsoluteUrl({ url: buildLocalePath({ basePath: bootstrap.config.basePath, locale, path: '/cardapio' }), publicBaseUrl: bootstrap.config.publicBaseUrl }) } : {};
    nodes.push({ '@type': 'Restaurant', ...common, ...menuUrl, ...(menuRange === undefined ? {} : { priceRange: menuRange }) });
  }
  return nodes;
}

// The markup only refines the page: a payload it cannot read means no markup, never a failed page.
function nodesOfSafely(params: JsonLdParams): JsonObject[] {
  try {
    return nodesOf(params);
  } catch {
    return [];
  }
}

// `<` becomes < so no company text can close the script element.
function serializeJsonLd(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

// schema.org markup for the landing: a LodgingBusiness and/or a Restaurant, only from data the company filled. Empty when it has neither.
export function buildSiteJsonLd(params: JsonLdParams): string {
  const nodes = nodesOfSafely(params);
  if (nodes.length === 0) return '';
  const document = nodes.length === 1 ? { '@context': 'https://schema.org', ...nodes[0] } : { '@context': 'https://schema.org', '@graph': nodes };
  return `<script type="application/ld+json">${serializeJsonLd(document)}</script>`;
}
