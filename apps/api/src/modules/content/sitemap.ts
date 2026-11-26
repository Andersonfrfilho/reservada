// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { buildSitemapXml } from '@adatechnology/content-contracts';
import type { ContentModule } from '@adatechnology/content-module';

import type { TenantsService } from '@/modules/tenants/tenants.service';

export const SITEMAP_PATH = '/reservas/sitemap.xml';
const SITE_PAGES = ['/reservas/', '/reservas/produtos', '/reservas/novidades'] as const;
const SITEMAP_CACHE_CONTROL = 'public, max-age=300';

// The site's own pages plus the published posts that content-module lists (the module does not own the sitemap).
export function createSitemapHandler(params: {
  readonly content: ContentModule;
  readonly tenantsService: TenantsService;
  readonly defaultTenantSlug: string;
  readonly publicBaseUrl: string;
}): (request: Request) => Promise<Response | undefined> {
  const baseUrl = params.publicBaseUrl.replace(/\/$/, '');
  return async (request) => {
    if (request.method !== 'GET' || new URL(request.url).pathname !== SITEMAP_PATH) return undefined;
    const tenant = await params.tenantsService.findBySlugOrUndefined(params.defaultTenantSlug);
    const listEntries = params.content.useCases.listSitemapEntries;
    const posts = tenant && listEntries ? await listEntries.execute({ companyId: tenant.id }) : [];
    const pages = SITE_PAGES.map((path) => ({ loc: `${baseUrl}${path}` }));
    return new Response(buildSitemapXml([...pages, ...posts]), {
      headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': SITEMAP_CACHE_CONTROL },
    });
  };
}
