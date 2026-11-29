// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { buildShowcasePayload } from '@/modules/catalog/showcase.routes';
import { escapeHtml } from '@/modules/legal/legalMarkdown';
import type { buildPublicSitePayload, buildSiteConfigPayload } from '@/modules/tenants/tenants.routes';
import { describeSiteDefault } from '@/shared/i18n/siteHeadText';
import type { SiteLocale } from '@/shared/i18n/siteLocales';

export const SITE_BOOTSTRAP_ELEMENT_ID = 'site-bootstrap';

// The same three payloads the public routes answer, so the site opens with the company's identity and content already in hand.
export type SiteBootstrap = {
  readonly config: ReturnType<typeof buildSiteConfigPayload>;
  readonly site: Awaited<ReturnType<typeof buildPublicSitePayload>>;
  readonly showcase?: Awaited<ReturnType<typeof buildShowcasePayload>>;
};

const ENVIRONMENT_ICON_FILE = 'favicon-staging-64.png';

// `<` becomes < so no text of the company can close the script element; the line separators break old parsers.
export function serializeBootstrap(bootstrap: SiteBootstrap): string {
  return JSON.stringify(bootstrap).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

function titleOf(site: SiteBootstrap['site']): string {
  return site.tagline === '' ? site.name : `${site.name} — ${site.tagline}`;
}

function absoluteUrl(params: { readonly url: string; readonly publicBaseUrl: string }): string {
  return params.url.startsWith('/') ? `${params.publicBaseUrl}${params.url}` : params.url;
}

function iconHref(params: { readonly bootstrap: SiteBootstrap; readonly prefix: string }): { readonly href: string; readonly type: string | undefined } | undefined {
  const { config, site } = params.bootstrap;
  const faviconUrl = site.brand.faviconUrl;
  if (config.environment === 'production') return faviconUrl === null ? undefined : { href: faviconUrl, type: undefined };
  return { href: `${params.prefix}/${ENVIRONMENT_ICON_FILE}?v=${encodeURIComponent(faviconUrl ?? 'default')}`, type: 'image/png' };
}

// Writes the company's own head and data into the site's index.html; the legal/menu injection runs after and still wins for its paths.
export function withSiteBootstrap(params: { readonly html: string; readonly bootstrap: SiteBootstrap; readonly prefix: string; readonly isLanding: boolean; readonly locale?: SiteLocale }): string {
  const { bootstrap, prefix } = params;
  const { site, config } = bootstrap;
  const title = escapeHtml(titleOf(site));
  const description = escapeHtml(site.tagline === '' ? describeSiteDefault({ locale: params.locale ?? 'pt-BR', siteName: site.name }) : site.tagline);
  const [heroPhoto] = site.photos['hero'] ?? [];
  const tags = [
    '<meta property="og:type" content="website" />',
    `<meta property="og:site_name" content="${escapeHtml(site.name)}" />`,
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${description}" />`,
    ...(heroPhoto === undefined ? [] : [`<meta property="og:image" content="${escapeHtml(absoluteUrl({ url: heroPhoto, publicBaseUrl: config.publicBaseUrl }))}" />`]),
    ...(heroPhoto !== undefined && params.isLanding ? [`<link rel="preload" as="image" href="${escapeHtml(heroPhoto)}" fetchpriority="high" />`] : []),
    `<script id="${SITE_BOOTSTRAP_ELEMENT_ID}" type="application/json">${serializeBootstrap(bootstrap)}</script>`,
  ];
  const icon = iconHref({ bootstrap, prefix });
  let html = params.html
    .replace(/<title>[^<]*<\/title>/, () => `<title>${title}</title>`)
    .replace(/<meta name="description" content="[^"]*" \/>/, () => `<meta name="description" content="${description}" />`);
  if (icon !== undefined) html = html.replace(/<link rel="icon" href="[^"]*" \/>/, () => `<link rel="icon" ${icon.type ? `type="${icon.type}" ` : ''}href="${escapeHtml(icon.href)}" />`);
  return html.replace('</head>', () => `${tags.join('')}</head>`);
}
