// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export const ADA_WEBSITE_URL = 'https://adatechnology.com.br';
export const DEFAULT_SITE_NAME = 'Reservada';
export const COOKIE_CONSENT_STORAGE_KEY = 'reservada:cookie-consent';
export const ANNOUNCEMENT_STORAGE_PREFIX = 'reservada:announcement:';
export const ANNOUNCEMENT_FALLBACK_CONDITIONS = 'Condições completas em breve';

const SITE_BASE_PATH_META = 'site-base-path';

// The deploy's SITE_BASE_PATH reaches the bundle at runtime (the server writes it into index.html); nothing about it is baked at build time.
function readSiteBasePath(): string {
  const content = document.querySelector(`meta[name="${SITE_BASE_PATH_META}"]`)?.getAttribute('content');
  return content ?? '/';
}

export const ROUTER_BASENAME = readSiteBasePath();
export const SITE_ASSET_PREFIX = ROUTER_BASENAME === '/' ? '/' : `${ROUTER_BASENAME}/`;

export function buildSitePath(path: string): string {
  return ROUTER_BASENAME === '/' ? path : `${ROUTER_BASENAME}${path}`;
}
