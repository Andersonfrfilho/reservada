// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { buildLocalePath, splitLocalePath, type SiteLocale } from '../../../api/src/shared/i18n/siteLocales';

const SITE_BASE_PATH_META = 'site-base-path';

// Typed without the DOM lib: the API's tests import site modules, and outside a browser there is no page (Portuguese, base `/`).
type BrowserGlobals = {
  readonly document?: { readonly querySelector: (selector: string) => { readonly getAttribute: (name: string) => string | null } | null };
  readonly location?: { readonly pathname: string; readonly search: string; readonly hash: string };
};
const browser = globalThis as BrowserGlobals;

// The deploy's SITE_BASE_PATH (written by the server into index.html); never baked at build time.
function readSiteRootPath(): string {
  return browser.document?.querySelector(`meta[name="${SITE_BASE_PATH_META}"]`)?.getAttribute('content') ?? '/';
}

function pathBelowRoot(pathname: string, root: string): string {
  if (root === '/') return pathname;
  if (pathname === root) return '/';
  return pathname.startsWith(`${root}/`) ? pathname.slice(root.length) : pathname;
}

function readLocaleFromLocation(root: string): SiteLocale {
  if (browser.location === undefined) return 'pt-BR';
  return splitLocalePath(pathBelowRoot(browser.location.pathname, root)).locale;
}

export const SITE_ROOT_PATH = readSiteRootPath();
// The language is the URL's: fixed for the page load (switching languages navigates to the other address).
export const CURRENT_LOCALE: SiteLocale = readLocaleFromLocation(SITE_ROOT_PATH);
// Router basename = deploy base + language prefix (`/`, `/en`, `/reservas/es`).
export const LOCALE_BASENAME = buildLocalePath({ basePath: SITE_ROOT_PATH, locale: CURRENT_LOCALE, path: '/' }).replace(/\/$/, '') || '/';

// The current address in another language, keeping the page, query and hash.
export function buildLocaleSwitchUrl(target: SiteLocale): string {
  const location = browser.location ?? { pathname: '/', search: '', hash: '' };
  const { path } = splitLocalePath(pathBelowRoot(location.pathname, SITE_ROOT_PATH));
  return `${buildLocalePath({ basePath: SITE_ROOT_PATH, locale: target, path })}${location.search}${location.hash}`;
}
