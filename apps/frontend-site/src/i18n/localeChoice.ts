// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { isSiteLocale, type SiteLocale } from '../../../api/src/shared/i18n/siteLocales';

import { buildLocaleSwitchUrl } from './currentLocale';

const LOCALE_CHOICE_STORAGE_KEY = 'reservada.locale';

// The visitor's own choice, kept only in this browser; storage may be blocked (private mode), so every access is guarded.
export function readStoredLocale(): SiteLocale | undefined {
  try {
    const value = window.localStorage.getItem(LOCALE_CHOICE_STORAGE_KEY);
    return isSiteLocale(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

export function storeLocale(locale: SiteLocale): void {
  try { window.localStorage.setItem(LOCALE_CHOICE_STORAGE_KEY, locale); } catch { /* storage blocked: the choice lasts for this page only */ }
}

export function switchLocale(locale: SiteLocale): void {
  storeLocale(locale);
  window.location.assign(buildLocaleSwitchUrl(locale));
}
