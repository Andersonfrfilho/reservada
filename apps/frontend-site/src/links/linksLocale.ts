// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { parseSiteLocale, type SiteLocale } from '../../../api/src/shared/i18n/siteLocales';

// The page's language is the URL's (`/links`, `/en/links`…); `?lang=` still wins so a bio link can force one.
export function resolveLinksLocale(params: { readonly search: string; readonly pageLocale: SiteLocale }): SiteLocale {
  return parseSiteLocale(new URLSearchParams(params.search).get('lang')) ?? params.pageLocale;
}
