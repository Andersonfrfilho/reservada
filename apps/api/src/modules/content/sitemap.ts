// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { buildSitemapXml } from '@adatechnology/content-contracts';
import type { ContentModule } from '@adatechnology/content-module';

import { LEGAL_PAGE_SLUG } from '@/modules/legal/legal.constant';
import { buildLocalePath, SITE_LOCALES } from '@/shared/i18n/siteLocales';
import type { TenantsService } from '@/modules/tenants/tenants.service';

const SITE_PAGES = ['/', '/produtos', '/cardapio', '/nossa-historia', '/novidades', ...Object.values(LEGAL_PAGE_SLUG).map((slug) => `/${slug}`)] as const;
const SITEMAP_CACHE_CONTROL = 'public, max-age=300';

// The site's own pages plus the published posts that content-module lists (the module does not own the sitemap).
export function createSitemapHandler(params: {
  readonly content: ContentModule;
  readonly tenantsService: TenantsService;
  readonly defaultTenantSlug: string;
  readonly publicBaseUrl: string;
  readonly siteBasePath: string;
  // Outside production the sitemap does not exist, so no search engine learns the non-production addresses.
  readonly isIndexable: boolean;
  // Ids of the active offers; each has its own detail page (`/detalhe?id=`).
  // Slugs of the segment pages the company turned on (`/<slug>`).
  readonly listSegmentSlugs?: (tenantId: string) => Promise<readonly string[]>;
  readonly listOfferIds?: (tenantId: string) => Promise<readonly string[]>;
}): (request: Request) => Promise<Response | undefined> {
  const baseUrl = params.publicBaseUrl.replace(/\/$/, '');
  const sitemapPath = buildLocalePath({ basePath: params.siteBasePath, locale: 'pt-BR', path: '/sitemap.xml' });
  return async (request) => {
    if (request.method !== 'GET' || new URL(request.url).pathname !== sitemapPath) return undefined;
    if (!params.isIndexable) return new Response('Not found', { status: 404 });
    const tenant = await params.tenantsService.findBySlugOrUndefined(params.defaultTenantSlug);
    const listEntries = params.content.useCases.listSitemapEntries;
    const posts = tenant && listEntries ? await listEntries.execute({ companyId: tenant.id }) : [];
    // Every page in every site language (each page's own <head> carries the hreflang alternates); posts stay in Portuguese.
    const offerIds = tenant && params.listOfferIds ? await params.listOfferIds(tenant.id) : [];
    const segmentSlugs = tenant && params.listSegmentSlugs ? await params.listSegmentSlugs(tenant.id) : [];
    const paths = [...SITE_PAGES, ...segmentSlugs.map((slug) => `/${slug}`), ...offerIds.map((id) => `/detalhe?id=${encodeURIComponent(id)}`)];
    const pages = paths.flatMap((path) => SITE_LOCALES.map((locale) => ({ loc: `${baseUrl}${buildLocalePath({ basePath: params.siteBasePath, locale, path })}` })));
    return new Response(buildSitemapXml([...pages, ...posts]), {
      headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': SITEMAP_CACHE_CONTROL },
    });
  };
}
