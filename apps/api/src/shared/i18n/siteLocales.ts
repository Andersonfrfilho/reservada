// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// The public site's languages. Portuguese is the source (and the fallback for every missing text); the panel stays pt-BR.
export const SITE_LOCALES = ['pt-BR', 'en', 'es', 'zh-CN'] as const;
export type SiteLocale = (typeof SITE_LOCALES)[number];

export const DEFAULT_SITE_LOCALE: SiteLocale = 'pt-BR';
export const TRANSLATED_SITE_LOCALES = ['en', 'es', 'zh-CN'] as const satisfies readonly SiteLocale[];
export type TranslatedSiteLocale = (typeof TRANSLATED_SITE_LOCALES)[number];

// The first path segment after the site base: `/` is Portuguese, `/en/...`, `/es/...`, `/zh/...`.
export const LOCALE_PATH_SEGMENTS: Readonly<Record<SiteLocale, string>> = { 'pt-BR': '', en: 'en', es: 'es', 'zh-CN': 'zh' };

// Each language written in its own language, as the switcher lists them.
export const LOCALE_NATIVE_NAMES: Readonly<Record<SiteLocale, string>> = { 'pt-BR': 'Português', en: 'English', es: 'Español', 'zh-CN': '中文 (简体)' };
export const LOCALE_SHORT_CODES: Readonly<Record<SiteLocale, string>> = { 'pt-BR': 'PT', en: 'EN', es: 'ES', 'zh-CN': '中文' };

// hreflang / og:locale values.
export const LOCALE_HREFLANG: Readonly<Record<SiteLocale, string>> = { 'pt-BR': 'pt-BR', en: 'en', es: 'es', 'zh-CN': 'zh-Hans' };
export const LOCALE_OG: Readonly<Record<SiteLocale, string>> = { 'pt-BR': 'pt_BR', en: 'en_US', es: 'es_ES', 'zh-CN': 'zh_CN' };

const ALIASES: Readonly<Record<string, SiteLocale>> = {
  pt: 'pt-BR', 'pt-br': 'pt-BR', en: 'en', es: 'es', zh: 'zh-CN', 'zh-cn': 'zh-CN', 'zh-hans': 'zh-CN', 'zh-sg': 'zh-CN',
};

export function isSiteLocale(value: unknown): value is SiteLocale {
  return typeof value === 'string' && (SITE_LOCALES as readonly string[]).includes(value);
}

export function isTranslatedLocale(value: unknown): value is TranslatedSiteLocale {
  return typeof value === 'string' && (TRANSLATED_SITE_LOCALES as readonly string[]).includes(value);
}

// `?lang=en`, `zh`, `pt-BR`, `zh-Hans`… → a site locale; anything else (or nothing) → undefined.
export function parseSiteLocale(value: string | null | undefined): SiteLocale | undefined {
  if (value === null || value === undefined) return undefined;
  const normalized = value.trim().toLowerCase();
  if (normalized === '') return undefined;
  return ALIASES[normalized] ?? ALIASES[normalized.split('-')[0] ?? ''];
}

// A browser language list (navigator.languages / Accept-Language order) → the first translated locale we serve, ignoring Portuguese.
export function suggestTranslatedLocale(languages: readonly string[]): TranslatedSiteLocale | undefined {
  for (const language of languages) {
    const locale = parseSiteLocale(language);
    if (locale === DEFAULT_SITE_LOCALE) return undefined;
    if (isTranslatedLocale(locale)) return locale;
  }
  return undefined;
}

type SplitLocalePathResult = { readonly locale: SiteLocale; readonly path: string };

// `/en/produtos` → { en, /produtos }; `/produtos` → { pt-BR, /produtos }. `path` is relative to the site base (starts with `/`).
export function splitLocalePath(path: string): SplitLocalePathResult {
  const segment = path.split('/')[1] ?? '';
  for (const locale of TRANSLATED_SITE_LOCALES) {
    if (segment !== LOCALE_PATH_SEGMENTS[locale]) continue;
    const rest = path.slice(segment.length + 1);
    return { locale, path: rest === '' ? '/' : rest };
  }
  return { locale: DEFAULT_SITE_LOCALE, path: path === '' ? '/' : path };
}

type BuildLocalePathParams = { readonly basePath: string; readonly locale: SiteLocale; readonly path: string };

// The inverse of splitLocalePath, with the deploy's SITE_BASE_PATH in front: (/reservas, en, /produtos) → /reservas/en/produtos.
export function buildLocalePath({ basePath, locale, path }: BuildLocalePathParams): string {
  const base = basePath === '/' ? '' : basePath;
  const segment = LOCALE_PATH_SEGMENTS[locale];
  const prefix = segment === '' ? base : `${base}/${segment}`;
  if (path === '/' || path === '') return prefix === '' ? '/' : `${prefix}/`;
  return `${prefix}${path.startsWith('/') ? path : `/${path}`}`;
}
