// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { LegalDocument } from '@/modules/legal/legalPageDocument';
import type { TenantMedia } from '@/modules/media/tenantMedia.store';
import { parseSiteLocale, type SiteLocale } from '@/shared/i18n/siteLocales';

import type { SiteBootstrap } from './siteBootstrap';
import type { SiteThemeStyles } from './siteThemeInjection';

// What the site and panel services need from the api to write the company into the first byte. All of it is public data.
export const FRONTEND_CONTEXT_PATH = {
  BOOTSTRAP: '/_frontend/bootstrap',
  THEME: '/_frontend/theme',
  LEGAL: '/_frontend/legal',
  FAVICON: '/_frontend/favicon',
} as const;

export type FrontendContextLoaders = {
  readonly loadSiteBootstrap: (locale: SiteLocale) => Promise<SiteBootstrap | undefined>;
  readonly loadThemeStyles: () => Promise<SiteThemeStyles | undefined>;
  readonly loadLegalDocument: (path: string, locale: SiteLocale) => Promise<LegalDocument | undefined>;
  readonly loadTenantFavicon: () => Promise<TenantMedia | undefined>;
};

const NO_STORE = { 'cache-control': 'no-store' } as const;

function jsonOf(value: unknown): Response {
  return value === undefined ? new Response(null, { status: 204, headers: NO_STORE }) : Response.json({ data: value }, { headers: NO_STORE });
}

function localeOf(url: URL): SiteLocale {
  return parseSiteLocale(url.searchParams.get('locale')) ?? 'pt-BR';
}

export function createFrontendContextHandler(loaders: FrontendContextLoaders): (request: Request) => Promise<Response | undefined> {
  return async (request) => {
    if (request.method !== 'GET') return undefined;
    const url = new URL(request.url);
    switch (url.pathname) {
      case FRONTEND_CONTEXT_PATH.BOOTSTRAP: return jsonOf(await loaders.loadSiteBootstrap(localeOf(url)));
      case FRONTEND_CONTEXT_PATH.THEME: return jsonOf(await loaders.loadThemeStyles());
      case FRONTEND_CONTEXT_PATH.LEGAL: return jsonOf(await loaders.loadLegalDocument(url.searchParams.get('path') ?? '', localeOf(url)));
      case FRONTEND_CONTEXT_PATH.FAVICON: {
        const icon = await loaders.loadTenantFavicon();
        return icon ? new Response(new Uint8Array(icon.bytes), { headers: { ...NO_STORE, 'content-type': icon.mime } }) : new Response(null, { status: 204, headers: NO_STORE });
      }
      default: return undefined;
    }
  };
}
