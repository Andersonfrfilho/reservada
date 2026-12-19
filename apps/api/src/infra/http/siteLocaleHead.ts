// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { escapeHtml } from '@/modules/legal/legalMarkdown';
import { describeProductDefault } from '@/shared/i18n/siteHeadText';
import { buildLocalePath, LOCALE_HREFLANG, LOCALE_OG, SITE_LOCALES, type SiteLocale } from '@/shared/i18n/siteLocales';

// Chinese glyphs: the company's fonts are Latin-only, so zh pages also load Noto Sans SC (Google Fonts serves it in unicode-range slices).
export const CJK_FONTS_STYLESHEET_URL = 'https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@400;500;700&display=swap';
export const CJK_THEME_CSS_FILE = 'theme-cjk.css';
const CJK_FAMILIES = "'Noto Sans SC', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Source Han Sans SC', sans-serif";
const PRODUCT_FONTS = { heading: "Fraunces, 'Fraunces Fallback', Georgia, 'Times New Roman', serif", body: "'Space Grotesk', 'Space Grotesk Fallback', system-ui, sans-serif" } as const;

// Every element that names the company font (headings, dialogs, buttons) also falls back to a Chinese font: CSS cannot append to a variable, so
// the stacks are rewritten whole for zh pages (same specificity trick as the dark palette: :root:lang wins over :root).
export function buildCjkThemeCss(fontFamilies: { readonly heading: string; readonly body: string } | null | undefined): string {
  const fonts = fontFamilies ?? PRODUCT_FONTS;
  return `:root:lang(zh-CN){--font-heading:${fonts.heading}, ${CJK_FAMILIES};--font-body:${fonts.body}, ${CJK_FAMILIES};}`;
}

export type WithLocaleHeadParams = {
  readonly html: string;
  readonly locale: SiteLocale;
  // The page below the site base and the language prefix (`/produtos`).
  readonly path: string;
  readonly siteBasePath: string;
  readonly publicBaseUrl: string | undefined;
  // `/reservas` or '' — where the site's own files are served.
  readonly assetPrefix: string;
  // A page that answers 404 points search engines nowhere: no canonical and no hreflang alternates.
  readonly isLinkless?: boolean;
};

function absolute(params: { readonly publicBaseUrl: string | undefined; readonly path: string }): string {
  return `${(params.publicBaseUrl ?? '').replace(/\/$/, '')}${params.path}`;
}

// The page's language for crawlers and screen readers: <html lang>, canonical, one alternate per language (+ x-default) and og:locale.
export function withLocaleHead(params: WithLocaleHeadParams): string {
  const { locale, path, siteBasePath, publicBaseUrl } = params;
  const urlOf = (target: SiteLocale): string => escapeHtml(absolute({ publicBaseUrl, path: buildLocalePath({ basePath: siteBasePath, locale: target, path }) }));
  const tags = [
    ...(params.isLinkless
      ? []
      : [
          `<link rel="canonical" href="${urlOf(locale)}" data-locale-head="canonical" />`,
          ...SITE_LOCALES.map((target) => `<link rel="alternate" hreflang="${LOCALE_HREFLANG[target]}" href="${urlOf(target)}" data-locale-head="${target}" />`),
          `<link rel="alternate" hreflang="x-default" href="${urlOf('pt-BR')}" data-locale-head="x-default" />`,
        ]),
    `<meta property="og:locale" content="${LOCALE_OG[locale]}" />`,
    ...SITE_LOCALES.filter((target) => target !== locale).map((target) => `<meta property="og:locale:alternate" content="${LOCALE_OG[target]}" />`),
    ...(locale === 'zh-CN' ? [`<link rel="stylesheet" href="${escapeHtml(CJK_FONTS_STYLESHEET_URL)}" />`, `<link rel="stylesheet" href="${params.assetPrefix}/${CJK_THEME_CSS_FILE}" />`] : []),
  ];
  return params.html
    .replace(/<html([^>]*?) lang="[^"]*"/, (_match, attributes: string) => `<html${attributes} lang="${locale}"`)
    .replace(/<meta name="description" content="Faça seu pedido de reserva: hospedagem, eventos e restaurante." \/>/, () => `<meta name="description" content="${escapeHtml(describeProductDefault(locale))}" />`)
    .replace('</head>', () => `${tags.join('')}</head>`);
}
