// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { escapeHtml } from '@/modules/legal/legalMarkdown';
import { describeProductDefault } from '@/shared/i18n/siteHeadText';
import { buildLocalePath, LOCALE_HREFLANG, LOCALE_OG, SITE_LOCALES, type SiteLocale } from '@/shared/i18n/siteLocales';

// Chinese glyphs: the company's fonts are Latin-only, so zh pages also load Noto Sans SC (Google Fonts serves it in unicode-range slices).
export const CJK_FONTS_STYLESHEET_URL = 'https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@400;500;700&display=swap';

export type WithLocaleHeadParams = {
  readonly html: string;
  readonly locale: SiteLocale;
  // The page below the site base and the language prefix (`/produtos`).
  readonly path: string;
  readonly siteBasePath: string;
  readonly publicBaseUrl: string | undefined;
};

function absolute(params: { readonly publicBaseUrl: string | undefined; readonly path: string }): string {
  return `${(params.publicBaseUrl ?? '').replace(/\/$/, '')}${params.path}`;
}

// The page's language for crawlers and screen readers: <html lang>, canonical, one alternate per language (+ x-default) and og:locale.
export function withLocaleHead(params: WithLocaleHeadParams): string {
  const { locale, path, siteBasePath, publicBaseUrl } = params;
  const urlOf = (target: SiteLocale): string => escapeHtml(absolute({ publicBaseUrl, path: buildLocalePath({ basePath: siteBasePath, locale: target, path }) }));
  const tags = [
    `<link rel="canonical" href="${urlOf(locale)}" data-locale-head="canonical" />`,
    ...SITE_LOCALES.map((target) => `<link rel="alternate" hreflang="${LOCALE_HREFLANG[target]}" href="${urlOf(target)}" data-locale-head="${target}" />`),
    `<link rel="alternate" hreflang="x-default" href="${urlOf('pt-BR')}" data-locale-head="x-default" />`,
    `<meta property="og:locale" content="${LOCALE_OG[locale]}" />`,
    ...SITE_LOCALES.filter((target) => target !== locale).map((target) => `<meta property="og:locale:alternate" content="${LOCALE_OG[target]}" />`),
    ...(locale === 'zh-CN' ? [`<link rel="stylesheet" href="${escapeHtml(CJK_FONTS_STYLESHEET_URL)}" />`] : []),
  ];
  return params.html
    .replace(/<html([^>]*?) lang="[^"]*"/, (_match, attributes: string) => `<html${attributes} lang="${locale}"`)
    .replace(/<meta name="description" content="Faça seu pedido de reserva: hospedagem, eventos e restaurante." \/>/, () => `<meta name="description" content="${escapeHtml(describeProductDefault(locale))}" />`)
    .replace('</head>', () => `${tags.join('')}</head>`);
}
