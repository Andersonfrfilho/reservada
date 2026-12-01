// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { LOCALE_BASENAME, SITE_ROOT_PATH } from '../i18n/currentLocale';

export const ADA_WEBSITE_URL = 'https://adatechnology.com.br';
export const DEFAULT_SITE_NAME = 'Reservada';
export const COOKIE_CONSENT_STORAGE_KEY = 'reservada:cookie-consent';
export const COOKIE_CONSENT_CHANGED_EVENT = 'reservada:cookie-consent-changed';
export const ANNOUNCEMENT_STORAGE_PREFIX = 'reservada:announcement:';
export const ANNOUNCEMENT_FALLBACK_CONDITIONS = 'Condições completas em breve';

// The deploy base and the language prefix come from the URL at runtime (see i18n/currentLocale); nothing about them is baked at build time.
export const ROUTER_BASENAME = LOCALE_BASENAME;
export const SITE_ASSET_PREFIX = SITE_ROOT_PATH === '/' ? '/' : `${SITE_ROOT_PATH}/`;

// A path of this site in the visitor's language (`/privacidade` → `/en/privacidade`).
export function buildSitePath(path: string): string {
  return ROUTER_BASENAME === '/' ? path : `${ROUTER_BASENAME}${path}`;
}
