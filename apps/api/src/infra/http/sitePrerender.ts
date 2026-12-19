// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { escapeHtml } from '@/modules/legal/legalMarkdown';
import { buildLocalePath, type SiteLocale } from '@/shared/i18n/siteLocales';
import { seoText } from '@/shared/i18n/siteSeoText';

import type { SiteBootstrap } from './siteBootstrap';
import type { SitePage } from './siteSeo';
import { hasMenu, placeLabel, type SiteOffer } from './siteSeoOffers';

const EMPTY_ROOT = '<div id="root"></div>';
const BODY_LIMIT = 2000;
const PRERENDER_CLASS = 'site-prerender';

type RenderParams = { readonly page: SitePage; readonly bootstrap: SiteBootstrap; readonly locale: SiteLocale };

function formatPrice(params: { readonly cents: number; readonly locale: SiteLocale }): string {
  return new Intl.NumberFormat(params.locale, { style: 'currency', currency: 'BRL', maximumFractionDigits: params.cents % 100 === 0 ? 0 : 2 }).format(params.cents / 100);
}

function paragraphs(text: string): string {
  return text.slice(0, BODY_LIMIT).split(/\n{2,}/).map((part) => part.trim()).filter((part) => part !== '').map((part) => `<p>${escapeHtml(part)}</p>`).join('');
}

function linkTo(params: { readonly bootstrap: SiteBootstrap; readonly locale: SiteLocale; readonly path: string; readonly label: string }): string {
  const href = buildLocalePath({ basePath: params.bootstrap.config.basePath, locale: params.locale, path: params.path });
  return `<a href="${escapeHtml(href)}">${escapeHtml(params.label)}</a>`;
}

function offerItem(params: RenderParams & { readonly offer: SiteOffer }): string {
  const { offer, locale } = params;
  const price = offer.priceCents === null || offer.priceCents <= 0 ? '' : ` — ${escapeHtml(seoText({ locale, key: 'fromPrice', values: { price: formatPrice({ cents: offer.priceCents, locale }) } }))}`;
  const summary = offer.description.trim() === '' ? '' : `<p>${escapeHtml(offer.description.trim().slice(0, 200))}</p>`;
  return `<li><h3>${linkTo({ bootstrap: params.bootstrap, locale, path: `/detalhe?id=${encodeURIComponent(offer.id)}`, label: offer.name })}${price}</h3>${summary}</li>`;
}

function offerList(params: RenderParams): string {
  return params.page.offers.length === 0 ? '' : `<ul>${params.page.offers.map((offer) => offerItem({ ...params, offer })).join('')}</ul>`;
}

function addressBlock(bootstrap: SiteBootstrap): string {
  const address = bootstrap.company?.address;
  const street = address === undefined ? '' : [[address.street, address.streetNumber].filter(Boolean).join(', '), address.district].filter(Boolean).join(' - ');
  const city = address === undefined ? '' : [address.city, address.state].filter(Boolean).join(' - ');
  const parts = [street, city || placeLabel(bootstrap.site), address?.postalCode ?? ''].filter((part) => part !== '');
  return parts.length === 0 ? '' : `<address>${escapeHtml(parts.join(', '))}</address>`;
}

function navigation(params: RenderParams): string {
  const { bootstrap, locale } = params;
  const entries = [
    { path: '/produtos', label: seoText({ locale, key: 'navProducts' }), isShown: true },
    { path: '/nossa-historia', label: seoText({ locale, key: 'navAbout' }), isShown: bootstrap.site.about.isEnabled },
    { path: '/novidades', label: seoText({ locale, key: 'navNews' }), isShown: bootstrap.site.news.hasPosts },
    { path: '/cardapio', label: seoText({ locale, key: 'navMenu' }), isShown: hasMenu(bootstrap) },
  ].filter((entry) => entry.isShown);
  return `<nav><ul>${entries.map((entry) => `<li>${linkTo({ bootstrap, locale, path: entry.path, label: entry.label })}</li>`).join('')}</ul></nav>`;
}

function detailBody(params: RenderParams): string {
  const { page, locale } = params;
  const { offer } = page;
  if (offer === undefined) return `${page.description === '' ? '' : `<p>${escapeHtml(page.description)}</p>`}`;
  const price = offer.priceCents === null || offer.priceCents <= 0 ? '' : `<p>${escapeHtml(seoText({ locale, key: 'fromPrice', values: { price: formatPrice({ cents: offer.priceCents, locale }) } }))}</p>`;
  const photo = offer.photoUrl === null ? '' : `<img src="${escapeHtml(offer.photoUrl)}" alt="${escapeHtml(offer.name)}" />`;
  return `${photo}${paragraphs(offer.description)}${offer.includes.trim() === '' ? '' : `<p>${escapeHtml(offer.includes)}</p>`}${offer.capacity.trim() === '' ? '' : `<p>${escapeHtml(offer.capacity)}</p>`}${price}`;
}

function bodyOf(params: RenderParams): string {
  const { page, bootstrap } = params;
  switch (page.kind) {
    case 'landing': return `<p>${escapeHtml(page.description)}</p>${offerList(params)}${addressBlock(bootstrap)}`;
    case 'segment': return `${paragraphs(page.segmentIntro ?? '')}${offerList(params)}`;
    case 'products': return `<p>${escapeHtml(page.description)}</p>${offerList(params)}`;
    case 'detail': return detailBody(params);
    case 'about': return paragraphs(`${bootstrap.site.about.summary}\n\n${bootstrap.site.about.body}`);
    case 'news':
    case 'article': return `<p>${escapeHtml(page.description)}</p>`;
    case 'other': return '';
  }
}

// Semantic, escaped HTML for crawlers that do not run scripts; React's createRoot replaces it on load.
// Visually hidden by the site's stylesheet: shown unstyled, it flashed in the browser's default font before React mounted.
export function renderSiteBody(params: RenderParams): string {
  if (params.page.kind === 'other') return '';
  return `<main class="${PRERENDER_CLASS}"><h1>${escapeHtml(params.page.heading)}</h1>${bodyOf(params)}${navigation(params)}</main>`;
}

export function withPrerenderedBody(params: RenderParams & { readonly html: string }): string {
  const body = renderSiteBody(params);
  return body === '' ? params.html : params.html.replace(EMPTY_ROOT, () => `<div id="root">${body}</div>`);
}
