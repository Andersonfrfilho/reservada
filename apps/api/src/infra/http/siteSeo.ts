// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { buildExcerpt, buildPostRef, type PublicPost } from '@adatechnology/content-contracts';

import { joinList, seoText } from '@/shared/i18n/siteSeoText';
import type { SiteLocale } from '@/shared/i18n/siteLocales';

import type { SiteBootstrap } from './siteBootstrap';
import { collectSiteOffers, hasRestaurant, placeLabel, RESTAURANT_OFFER_ID, toAbsoluteUrl, type SiteOffer } from './siteSeoOffers';

export type SitePageKind = 'landing' | 'products' | 'detail' | 'about' | 'news' | 'article' | 'segment' | 'other';

// What a public page says about itself in <head> and in the prerendered body.
export type SitePage = {
  readonly kind: SitePageKind;
  readonly title: string;
  readonly description: string;
  readonly imageUrl: string | undefined;
  // Page below the site base and the language prefix, with the only query that identifies a page (`?id=` on /detalhe).
  readonly canonicalPath: string;
  readonly heading: string;
  readonly offers: readonly SiteOffer[];
  readonly offer: SiteOffer | undefined;
  // Set only on a published news post: the head then says `og:type=article` with its publication time.
  readonly article?: { readonly publishedTime: string };
  // Set only on a segment page: the company's own introduction, written into the prerendered body.
  readonly segmentIntro?: string;
};

export type SitePageQuery = { readonly id?: string | undefined; readonly tipo?: string | undefined };

const DESCRIPTION_LIMIT = 160;
const OFFER_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const PRODUCT_TYPES = { hospedagem: 'lodging', eventos: 'event', restaurante: 'restaurant' } as const;
const NAMES_LIMIT = 4;

export function readSitePageQuery(searchParams: URLSearchParams): SitePageQuery {
  const id = searchParams.get('id') ?? undefined;
  return { id: id !== undefined && OFFER_ID_PATTERN.test(id) ? id : undefined, tipo: searchParams.get('tipo') ?? undefined };
}

export function truncateDescription(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= DESCRIPTION_LIMIT) return flat;
  const cut = flat.slice(0, DESCRIPTION_LIMIT - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), 1)).replace(/[,;:.\s]+$/, '')}…`;
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

type Context = {
  readonly bootstrap: SiteBootstrap;
  readonly locale: SiteLocale;
  readonly offers: readonly SiteOffer[];
  readonly place: string;
  readonly name: string;
  readonly image: string | undefined;
};

type ProductKind = 'lodging' | 'event' | 'restaurant';

// Words for what the company offers (lodging, events, restaurant), only the kinds it has; `only` narrows to one.
function kindLabels(context: Context, only?: ProductKind): readonly string[] {
  const { offers, locale } = context;
  const present: readonly (readonly [ProductKind, boolean, 'lodging' | 'events' | 'restaurant'])[] = [
    ['lodging', offers.some((offer) => offer.category === 'lodging'), 'lodging'],
    ['event', offers.some((offer) => offer.category === 'event'), 'events'],
    ['restaurant', hasRestaurant(context.bootstrap), 'restaurant'],
  ];
  return present.filter(([kind, isPresent]) => isPresent && (only === undefined || only === kind)).map(([, , key]) => seoText({ locale, key }));
}

function withPlace(context: Context, keys: { readonly plain: Parameters<typeof seoText>[0]['key']; readonly inPlace: Parameters<typeof seoText>[0]['key'] }, values: Record<string, string>): string {
  const { locale, place, name } = context;
  return seoText({ locale, key: place === '' ? keys.plain : keys.inPlace, values: { name, place, ...values } });
}

function landingPage(context: Context): SitePage {
  const labels = kindLabels(context);
  const { site } = context.bootstrap;
  const offers = labels.length === 0 ? '' : joinList({ locale: context.locale, items: labels });
  const title = offers === '' ? (site.tagline === '' ? context.name : `${context.name} — ${site.tagline}`) : withPlace(context, { plain: 'homeTitle', inPlace: 'homeTitleInPlace' }, { offers });
  const description = offers === '' ? site.tagline : withPlace(context, { plain: 'homeDescription', inPlace: 'homeDescriptionInPlace' }, { offers });
  return { kind: 'landing', title, description, imageUrl: context.image, canonicalPath: '/', heading: context.name, offers: context.offers, offer: undefined };
}

function productsPage(context: Context, tipo: string | undefined): SitePage {
  const kind = tipo !== undefined && Object.hasOwn(PRODUCT_TYPES, tipo) ? PRODUCT_TYPES[tipo as keyof typeof PRODUCT_TYPES] : undefined;
  const offers = kind === undefined ? context.offers : context.offers.filter((offer) => offer.category === kind);
  const labels = kindLabels(context, kind);
  const type = capitalize(joinList({ locale: context.locale, items: labels }));
  const names = joinList({ locale: context.locale, items: offers.slice(0, NAMES_LIMIT).map((offer) => offer.name) });
  const title = type === '' ? context.name : seoText({ locale: context.locale, key: 'productsTitle', values: { type, name: context.name } });
  const description = type === '' || names === '' ? '' : withPlace(context, { plain: 'productsDescription', inPlace: 'productsDescriptionInPlace' }, { type, names });
  return { kind: 'products', title, description, imageUrl: context.image, canonicalPath: '/produtos', heading: type === '' ? context.name : type, offers, offer: undefined };
}

function detailPage(context: Context, id: string | undefined): SitePage {
  const offer = context.offers.find((candidate) => candidate.id === id);
  if (id === RESTAURANT_OFFER_ID && hasRestaurant(context.bootstrap)) return restaurantDetail(context);
  if (offer === undefined) return { ...landingPage(context), kind: 'other', canonicalPath: '/detalhe' };
  const title = seoText({ locale: context.locale, key: 'detailTitle', values: { offer: offer.name, name: context.name } });
  const description = offer.description.trim() !== '' ? offer.description : withPlace(context, { plain: 'detailDescription', inPlace: 'detailDescriptionInPlace' }, { offer: offer.name });
  return { kind: 'detail', title, description, imageUrl: offer.photoUrl ?? context.image, canonicalPath: `/detalhe?id=${encodeURIComponent(offer.id)}`, heading: offer.name, offers: [], offer };
}

function restaurantDetail(context: Context): SitePage {
  const { restaurant } = context.bootstrap.site;
  const label = capitalize(seoText({ locale: context.locale, key: 'restaurant' }));
  const heading = restaurant.title === '' ? label : restaurant.title;
  const description = restaurant.summary !== '' ? restaurant.summary : withPlace(context, { plain: 'detailDescription', inPlace: 'detailDescriptionInPlace' }, { offer: heading });
  return {
    kind: 'detail', title: seoText({ locale: context.locale, key: 'detailTitle', values: { offer: heading, name: context.name } }), description, imageUrl: context.image,
    canonicalPath: `/detalhe?id=${RESTAURANT_OFFER_ID}`, heading, offers: [], offer: undefined,
  };
}

function aboutPage(context: Context): SitePage {
  const { about } = context.bootstrap.site;
  const hasAbout = about.isEnabled && about.title !== '';
  const title = hasAbout ? seoText({ locale: context.locale, key: 'aboutTitle', values: { title: about.title, name: context.name } }) : seoText({ locale: context.locale, key: 'aboutFallbackTitle', values: { name: context.name } });
  const description = about.isEnabled && about.summary !== '' ? about.summary : landingPage(context).description;
  return { kind: 'about', title, description, imageUrl: context.image, canonicalPath: '/nossa-historia', heading: hasAbout ? about.title : context.name, offers: [], offer: undefined };
}

function newsPage(context: Context): SitePage {
  const title = seoText({ locale: context.locale, key: 'newsTitle', values: { name: context.name } });
  const description = seoText({ locale: context.locale, key: 'newsDescription', values: { name: context.name } });
  return { kind: 'news', title, description, imageUrl: context.image, canonicalPath: '/novidades', heading: title, offers: [], offer: undefined };
}

function postPage(context: Context, post: PublicPost): SitePage {
  const description = post.seoDescription ?? post.excerpt ?? buildExcerpt(post.body);
  return {
    kind: 'article', title: post.seoTitle ?? `${post.title} — ${context.name}`, description, imageUrl: post.coverImageUrl ?? context.image,
    canonicalPath: `/novidades/${buildPostRef(post)}`, heading: post.title, offers: [], offer: undefined, article: { publishedTime: post.publishedAt },
  };
}

function segmentPage(context: Context, segment: SiteBootstrap['site']['segments'][number]): SitePage {
  const title = segment.seoTitle !== '' ? segment.seoTitle : `${segment.title} — ${context.name}`;
  const description = segment.seoDescription !== '' ? segment.seoDescription : segment.intro !== '' ? segment.intro : segment.title;
  // In the order the company listed them (what the SPA shows), skipping ids that are no longer offered.
  const offers = segment.packageIds.flatMap((id) => context.offers.filter((offer) => offer.id === id));
  return {
    kind: 'segment', title, description, imageUrl: segment.imageUrl ?? context.image, canonicalPath: `/${segment.slug}`, heading: segment.title, offers, offer: undefined, segmentIntro: segment.intro,
  };
}

// Pages this module does not describe (legal, menu, links, account, posts) keep the company's generic head.
function genericPage(context: Context, pagePath: string): SitePage {
  const { site } = context.bootstrap;
  const title = site.tagline === '' ? context.name : `${context.name} — ${site.tagline}`;
  return { kind: 'other', title, description: site.tagline, imageUrl: context.image, canonicalPath: pagePath, heading: context.name, offers: [], offer: undefined };
}

export function resolveSitePage(params: { readonly bootstrap: SiteBootstrap; readonly locale: SiteLocale; readonly pagePath: string; readonly query: SitePageQuery; readonly post?: PublicPost | undefined }): SitePage {
  const { bootstrap, locale, pagePath, query, post } = params;
  const { site, config } = bootstrap;
  const [heroPhoto] = site.photos['hero'] ?? [];
  const context: Context = {
    bootstrap, locale, offers: collectSiteOffers(bootstrap), place: placeLabel(site), name: site.name,
    image: heroPhoto === undefined ? undefined : toAbsoluteUrl({ url: heroPhoto, publicBaseUrl: config.publicBaseUrl }),
  };
  const withImage = (page: SitePage): SitePage => ({ ...page, imageUrl: page.imageUrl === undefined ? undefined : toAbsoluteUrl({ url: page.imageUrl, publicBaseUrl: config.publicBaseUrl }) });
  const page = ((): SitePage => {
    switch (pagePath) {
      case '/': return landingPage(context);
      case '/produtos': return productsPage(context, query.tipo);
      case '/detalhe': return detailPage(context, query.id);
      case '/nossa-historia': return aboutPage(context);
      case '/novidades': return newsPage(context);
      default: {
        const segment = (site.segments ?? []).find((candidate) => `/${candidate.slug}` === pagePath);
        if (segment !== undefined) return segmentPage(context, segment);
        return post === undefined ? genericPage(context, pagePath) : postPage(context, post);
      }
    }
  })();
  return withImage({ ...page, description: truncateDescription(page.description) });
}
