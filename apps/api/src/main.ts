// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { resolve } from 'node:path';

import { environment, resolveAppEnvironment } from '@/config/environment';
import { closeDatabase, database } from '@/infra/database/connection';
import { runMigrations } from '@/infra/database/migrate';
import { startContentScheduler } from '@adatechnology/content-module';
import { TRUSTED_PROXY_HEADER, resolveClientIp } from '@adatechnology/module-http';
import { LEGAL_SLUGS, LINKS_PATH, MENU_PATH, buildLegalDocument, buildLinksDocument, buildMenuDocument, type LegalDocument } from '@/modules/legal/legalPageDocument';
import { createStaticHandler } from '@/infra/http/staticFiles';
import { isMarkedEnvironment } from '@/modules/mail/mailEnvironmentMark';
import { TenantFaviconCache } from '@/infra/http/tenantFaviconCache';
import type { TenantMedia } from '@/modules/media/tenantMedia.store';
import { buildPublicTheme } from '@/modules/company/companyTheme';
import type { SiteBootstrap } from '@/infra/http/siteBootstrap';
import { buildSiteThemeStyles, type SiteThemeStyles } from '@/infra/http/siteThemeInjection';
import { createLogger } from '@/shared/logging/logger';

import { createStaffUserModule } from '@/modules/staff/staffUserModule';
import { createApplication } from './app';

const logger = createLogger('main');
const SHUTDOWN_TIMEOUT_MS = 10_000;
// 9 MB: the 8 MB ambient audio plus the multipart envelope; every other route is capped lower by its own check.
const MAXIMUM_REQUEST_BODY_BYTES = 9 * 1024 * 1024;

const REPOSITORY_ROOT = environment.STATIC_ROOT ?? resolve(import.meta.dir, '../../..');

if (environment.NODE_ENV === 'production') await runMigrations();

const faviconCache = new TenantFaviconCache(loadTenantFavicon);
const application = createApplication({
  environment, database, userModule: await createStaffUserModule({ database, environment }), onFaviconChanged: () => faviconCache.invalidate(),
});
await application.initialize();
application.services.certificateExpiryCheck.start();
const { tenantsService, mediaStore } = application.services;
async function loadTenantFavicon(): Promise<TenantMedia | undefined> {
  const tenant = await tenantsService.findBySlugOrUndefined(environment.DEFAULT_TENANT_SLUG);
  const mediaId = tenant?.siteSettings.brand?.faviconId;
  return tenant && mediaId ? mediaStore.find({ tenantId: tenant.id, mediaId }) : undefined;
}
async function loadLegalDocument(path: string): Promise<LegalDocument | undefined> {
  const isMenu = path === MENU_PATH;
  const isLinks = path === LINKS_PATH;
  if (!isMenu && !isLinks && !LEGAL_SLUGS.has(path)) return undefined;
  const tenant = await tenantsService.findBySlugOrUndefined(environment.DEFAULT_TENANT_SLUG);
  if (isLinks) return tenant ? buildLinksDocument({ siteName: tenant.name, tagline: tenant.siteSettings.tagline ?? '' }) : undefined;
  if (isMenu) return tenant ? buildMenuDocument({ siteName: tenant.name, summary: tenant.siteSettings.restaurant?.summary ?? '' }) : undefined;
  const view = tenant ? await application.services.legalPagesService.renderBySlug({ tenant, slug: path }) : undefined;
  return tenant && view ? buildLegalDocument({ view, siteName: tenant.name }) : undefined;
}
async function loadThemeStyles(): Promise<SiteThemeStyles | undefined> {
  const tenant = await tenantsService.findBySlugOrUndefined(environment.DEFAULT_TENANT_SLUG);
  return tenant ? buildSiteThemeStyles(buildPublicTheme(tenant.siteSettings.theme)) : undefined;
}
async function loadSiteBootstrap(): Promise<SiteBootstrap | undefined> {
  const tenant = await tenantsService.findBySlugOrUndefined(environment.DEFAULT_TENANT_SLUG);
  if (!tenant) return undefined;
  // A failure here only costs the first-paint data: the site falls back to fetching it.
  return application.services.loadSiteBootstrap(tenant).catch((error: unknown) => {
    logger.warn('site bootstrap failed', { error: error instanceof Error ? error.message : 'unknown' });
    return undefined;
  });
}
const serveStatic = createStaticHandler({ repositoryRoot: REPOSITORY_ROOT, loadLegalDocument, loadThemeStyles, loadSiteBootstrap, siteBasePath: environment.SITE_BASE_PATH, loadTenantFavicon: () => faviconCache.get(), isEnvironmentMarked: isMarkedEnvironment(resolveAppEnvironment(environment)) });

const server = Bun.serve({
  port: environment.PORT,
  idleTimeout: 120,
  development: false,
  maxRequestBodySize: MAXIMUM_REQUEST_BODY_BYTES,
  error: () => new Response('Erro interno', { status: 500 }),
  fetch: async (request, bunServer) => {
    const ip = resolveClientIp({ headers: request.headers, socketAddress: bunServer.requestIP(request)?.address, trustedHeader: environment.TRUSTED_PROXY_HEADER });
    const apiResponse = await application.router.handle(request, ip);
    if (apiResponse) return apiResponse;
    const sitemapResponse = await application.handleSitemap(request);
    if (sitemapResponse) return sitemapResponse;
    return (await serveStatic(request)) ?? new Response('Not found', { status: 404 });
  },
});

if (environment.NODE_ENV === 'production' && environment.TRUSTED_PROXY_HEADER === TRUSTED_PROXY_HEADER.NONE) {
  logger.warn('TRUSTED_PROXY_HEADER is none in production: every client shares the proxy IP and rate limits collapse');
}

application.whatsapp.worker.start();
application.mailJobs.start();
// Sends the durable delivery queue and runs the module's schedules (one instance at a time, by advisory lock).
application.notificationRuntime.start();
// Publishes due scheduled posts and recurrences every minute (one cycle at a time; rows locked in Postgres).
const stopContentScheduler = startContentScheduler({ module: application.content, logger: createLogger('content-scheduler') });
logger.info('server started', { port: server.port, whatsappMode: environment.WHATSAPP_MODE });

let isShuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (isShuttingDown) return;
  isShuttingDown = true;
  logger.info('shutting down', { signal });
  const forceExit = setTimeout(() => process.exit(1), SHUTDOWN_TIMEOUT_MS);
  stopContentScheduler();
  application.mailJobs.stop();
  await application.notificationRuntime.stop();
  application.whatsapp.worker.stop();
  await server.stop();
  await closeDatabase();
  clearTimeout(forceExit);
  process.exit(0);
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
