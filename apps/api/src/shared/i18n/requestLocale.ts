// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { DEFAULT_SITE_LOCALE, parseSiteLocale, type SiteLocale } from './siteLocales';

// The site sends `?lang=en|es|zh` on every public call; absent or unknown means Portuguese.
export function readRequestLocale(url: URL): SiteLocale {
  return parseSiteLocale(url.searchParams.get('lang')) ?? DEFAULT_SITE_LOCALE;
}
