// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { resolve } from 'node:path';

import { environment, resolveAppEnvironment } from '@/config/environment';
import { closeDatabase, database, sqlClient } from '@/infra/database/connection';
import { createPostgresEventRelay } from '@/infra/realtime/postgresEventRelay';
import { runMigrations } from '@/infra/database/migrate';
import { pauseStagingMenuOptions } from '@/infra/database/stagingMenuAdjustments';
import { ContentError, type PublicPost } from '@adatechnology/content-contracts';
import { startContentScheduler } from '@adatechnology/content-module';
import { TRUSTED_PROXY_HEADER, resolveClientIp } from '@adatechnology/module-http';
import type { LegalDocument } from '@/modules/legal/legalPageDocument';
import { loadLocalizedLegalDocument } from '@/modules/legal/loadLocalizedLegalDocument';
import type { SiteLocale } from '@/shared/i18n/siteLocales';
import { createFrontendContextHandler } from '@/infra/http/frontendContext';
import { withNoindexHeader } from '@/infra/http/searchIndexing';
import { createStaticHandler } from '@/infra/http/staticFiles';
import { isMarkedEnvironment } from '@/modules/mail/mailEnvironmentMark';
import { TenantFaviconCache } from '@/infra/http/tenantFaviconCache';
import type { TenantMedia } from '@/modules/media/tenantMedia.store';
import { buildPublicTheme } from '@/modules/company/companyTheme';
import type { SiteBootstrap } from '@/infra/http/siteBootstrap';
import { buildSiteThemeStyles, type SiteThemeStyles } from '@/infra/http/siteThemeInjection';
import { createLogger } from '@/shared/logging/logger';
import { flushErrorTracking, initErrorTracking, reportUnexpectedError } from '@/shared/observability/errorTracking';

import { createStaffUserModule } from '@/modules/staff/staffUserModule';
import { createApplication } from './app';

const logger = createLogger('main');
const SHUTDOWN_TIMEOUT_MS = 10_000;
// 9 MB: the 8 MB ambient audio plus the multipart envelope; every other route is capped lower by its own check.
const MAXIMUM_REQUEST_BODY_BYTES = 9 * 1024 * 1024;

const REPOSITORY_ROOT = environment.STATIC_ROOT ?? resolve(import.meta.dir, '../../..');

const PROCESS_ROLE = environment.PROCESS_ROLE;
initErrorTracking({ dsn: environment.SENTRY_DSN, environment: environment.SENTRY_ENVIRONMENT ?? resolveAppEnvironment(environment), release: environment.RAILWAY_GIT_COMMIT_SHA, role: PROCESS_ROLE });
const isServingHttp = PROCESS_ROLE === 'all' || PROCESS_ROLE === 'api';
const isRunningBackground = PROCESS_ROLE === 'all' || PROCESS_ROLE === 'worker';

// Only the api migrates and seeds: two processes doing it at the same boot would race.
if (isServingHttp && environment.NODE_ENV === 'production') await runMigrations();

const faviconCache = new TenantFaviconCache(loadTenantFavicon);
const application = createApplication({
  environment, database, userModule: await createStaffUserModule({ database, environment }), onFaviconChanged: () => faviconCache.invalidate(),
  ...(PROCESS_ROLE === 'all' ? {} : { eventRelay: createPostgresEventRelay({ sql: sqlClient }) }),
});
if (PROCESS_ROLE === 'cron') await runDailyJobsAndExit();
// Staging only: the first menu of the robot without the restaurant, the advance order and the team call (see the module). Before `initialize`, which seeds the menu flows from these options.
if (isServingHttp && resolveAppEnvironment(environment) === 'staging') {
  const stagingTenant = await application.services.tenantsService.findBySlugOrUndefined(environment.DEFAULT_TENANT_SLUG);
  if (stagingTenant) {
    const pausedCount = await pauseStagingMenuOptions({ database, tenantId: stagingTenant.id });
    if (pausedCount > 0) logger.info('staging menu options paused', { count: pausedCount });
  }
}
if (isServingHttp) await application.initialize();
if (PROCESS_ROLE === 'all') {
  application.services.certificateExpiryCheck.start();
  application.services.exchangeRatesJob?.start();
}

// The daily jobs as a Railway cron service: each run does its work once and the process leaves.
async function runDailyJobsAndExit(): Promise<never> {
  const results = await Promise.allSettled([application.services.certificateExpiryCheck.runOnce(), application.services.exchangeRatesJob?.runOnce(), application.services.stalePendingExpiry.runOnce(), application.services.overdueHoldSweep.runOnce(), application.reservationJobs.worker.purgeFinished(),
    // Fixed accounts to pay: keeps the next months of due dates of every company (idempotent).
    application.services.expenses.expenses.generateOccurrences().then(() => application.services.scheduleExpenseReminders()),
    application.services.scheduleStockReminders()]);
  for (const result of results) {
    if (result.status !== 'rejected') continue;
    logger.error('daily job failed', { error: result.reason instanceof Error ? result.reason.message : 'unknown' });
    reportUnexpectedError(result.reason);
  }
  await flushErrorTracking();
  await closeDatabase();
  process.exit(results.some((result) => result.status === 'rejected') ? 1 : 0);
}
const { tenantsService, mediaStore } = application.services;
async function loadTenantFavicon(): Promise<TenantMedia | undefined> {
  const tenant = await tenantsService.findBySlugOrUndefined(environment.DEFAULT_TENANT_SLUG);
  const mediaId = tenant?.siteSettings.brand?.faviconId;
  return tenant && mediaId ? mediaStore.find({ tenantId: tenant.id, mediaId }) : undefined;
}
async function loadLegalDocument(path: string, locale: SiteLocale): Promise<LegalDocument | undefined> {
  const tenant = await tenantsService.findBySlugOrUndefined(environment.DEFAULT_TENANT_SLUG);
  if (!tenant) return undefined;
  const { legalPagesService, translationsService } = application.services;
  return loadLocalizedLegalDocument({ tenant, path, locale, legalPagesService, translations: translationsService });
}
async function loadThemeStyles(): Promise<SiteThemeStyles | undefined> {
  const tenant = await tenantsService.findBySlugOrUndefined(environment.DEFAULT_TENANT_SLUG);
  return tenant ? buildSiteThemeStyles(buildPublicTheme(tenant.siteSettings.theme)) : undefined;
}
async function loadSiteBootstrap(locale: SiteLocale): Promise<SiteBootstrap | undefined> {
  const tenant = await tenantsService.findBySlugOrUndefined(environment.DEFAULT_TENANT_SLUG);
  if (!tenant) return undefined;
  // A failure here only costs the first-paint data: the site falls back to fetching it.
  return application.services.loadSiteBootstrap(tenant, locale).catch((error: unknown) => {
    logger.warn('site bootstrap failed', { error: error instanceof Error ? error.message : 'unknown' });
    return undefined;
  });
}
async function loadSitePost(reference: string): Promise<PublicPost | undefined> {
  const tenant = await tenantsService.findBySlugOrUndefined(environment.DEFAULT_TENANT_SLUG);
  if (!tenant) return undefined;
  // Draft, archived, scheduled and unknown posts all answer "not found": the page keeps the generic head.
  return application.content.useCases.getPublishedPostBySlug.execute({ companyId: tenant.id, slug: reference }).catch((error: unknown) => {
    if (!(error instanceof ContentError)) logger.warn('site post lookup failed', { error: error instanceof Error ? error.message : 'unknown' });
    return undefined;
  });
}
const serveFrontendContext = createFrontendContextHandler({ loadSiteBootstrap, loadThemeStyles, loadLegalDocument, loadSitePost, loadTenantFavicon: () => faviconCache.get() });
const isServingFrontends = environment.SERVE_FRONTENDS === 'true';
const isEnvironmentMarked = isMarkedEnvironment(resolveAppEnvironment(environment));
const serveStatic = createStaticHandler({ repositoryRoot: REPOSITORY_ROOT, publicBaseUrl: environment.PUBLIC_BASE_URL, panelOrigin: environment.PANEL_ORIGIN, loadLegalDocument, loadThemeStyles, loadSiteBootstrap, loadSitePost, siteBasePath: environment.SITE_BASE_PATH, loadTenantFavicon: () => faviconCache.get(), isEnvironmentMarked });

async function handleHttp(request: Request, ip: string): Promise<Response> {
  const contextResponse = await serveFrontendContext(request);
  if (contextResponse) return contextResponse;
  const apiResponse = await application.router.handle(request, ip);
  if (apiResponse) return apiResponse;
  const sitemapResponse = await application.handleSitemap(request);
  if (sitemapResponse) return sitemapResponse;
  const staticResponse = isServingFrontends ? await serveStatic(request) : undefined;
  return staticResponse ?? new Response('Not found', { status: 404 });
}

const server = Bun.serve({
  port: environment.PORT,
  hostname: environment.HOST,
  idleTimeout: 120,
  development: false,
  maxRequestBodySize: MAXIMUM_REQUEST_BODY_BYTES,
  error: (error) => {
    reportUnexpectedError(error);
    return new Response('Erro interno', { status: 500 });
  },
  fetch: async (request, bunServer) => {
    // The worker answers only its health check; every request of the product goes to the api.
    if (!isServingHttp) return new URL(request.url).pathname === '/v1/health' ? Response.json({ data: { status: 'ok' } }) : new Response('Not found', { status: 404 });
    const ip = resolveClientIp({ headers: request.headers, socketAddress: bunServer.requestIP(request)?.address, trustedHeader: environment.TRUSTED_PROXY_HEADER });
    const response = await handleHttp(request, ip);
    // Outside production nothing this host answers may reach a search index (site, api JSON, media).
    return isEnvironmentMarked ? withNoindexHeader(response) : response;
  },
});

if (environment.NODE_ENV === 'production' && environment.TRUSTED_PROXY_HEADER === TRUSTED_PROXY_HEADER.NONE) {
  logger.warn('TRUSTED_PROXY_HEADER is none in production: every client shares the proxy IP and rate limits collapse');
}

if (isRunningBackground) {
  application.whatsapp.worker.start();
  // Panel replies waiting for a retry, and the loop that answers any customer left waiting (one instance at a time, by advisory lock).
  application.whatsapp.outbound.start();
  application.whatsapp.watchdog.start();
  application.whatsapp.idleFlowCloser.start();
  application.mailJobs.start();
  application.marketingConversions.start();
  application.googleCalendarWorker.start();
  application.guestGoogleCalendarWorker.start();
  // Sends the durable delivery queue and runs the module's schedules (one instance at a time, by advisory lock).
  application.notificationRuntime.start();
  application.reservationJobs.worker.start();
  application.paymentWebhookRecovery.start();
  application.channelSync.start();
}
// Publishes due scheduled posts and recurrences every minute (one cycle at a time; rows locked in Postgres).
const stopContentScheduler = isRunningBackground ? startContentScheduler({ module: application.content, logger: createLogger('content-scheduler') }) : () => undefined;
logger.info('server started', { port: server.port, role: PROCESS_ROLE, whatsappMode: environment.WHATSAPP_MODE });

let isShuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (isShuttingDown) return;
  isShuttingDown = true;
  logger.info('shutting down', { signal });
  const forceExit = setTimeout(() => process.exit(1), SHUTDOWN_TIMEOUT_MS);
  stopContentScheduler();
  application.mailJobs.stop();
  application.marketingConversions.stop();
  application.googleCalendarWorker.stop();
  application.guestGoogleCalendarWorker.stop();
  await application.notificationRuntime.stop();
  application.paymentWebhookRecovery.stop();
  application.channelSync.stop();
  await application.reservationJobs.worker.stop();
  application.whatsapp.worker.stop();
  application.whatsapp.outbound.stop();
  application.whatsapp.watchdog.stop();
  application.whatsapp.idleFlowCloser.stop();
  await server.stop();
  await flushErrorTracking();
  await closeDatabase();
  clearTimeout(forceExit);
  process.exit(0);
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
