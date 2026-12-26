// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// The site or the panel as its own service: serves the built front, writes the company into the first byte (asked of the api
// over the private network) and forwards /v1 to the api, so the browser keeps one origin and its cookies.
import { resolve } from 'node:path';

import type { PublicPost } from '@adatechnology/content-contracts';
import { z } from 'zod';

import { FRONTEND_CONTEXT_PATH } from '@/infra/http/frontendContext';
import type { SiteBootstrap } from '@/infra/http/siteBootstrap';
import type { SiteThemeStyles } from '@/infra/http/siteThemeInjection';
import { ROBOTS_TXT_PATH, serveRobotsTxt, withNoindexHeader } from '@/infra/http/searchIndexing';
import { createStaticHandler } from '@/infra/http/staticFiles';
import { fetchUpstream, UpstreamTimeoutError } from '@/infra/http/upstreamFetch';
import { redirectWwwHost } from '@/infra/http/wwwRedirect';
import type { LegalDocument } from '@/modules/legal/legalPageDocument';
import type { TenantMedia } from '@/modules/media/tenantMedia.store';
import { DEFAULT_SITE_BASE_PATH, isValidSiteBasePath } from '@/modules/site/sitePath';
import type { SiteLocale } from '@/shared/i18n/siteLocales';
import { createLogger } from '@/shared/logging/logger';
import { flushErrorTracking, initErrorTracking, reportUnexpectedError } from '@/shared/observability/errorTracking';

const FRONTEND_ROLE = { SITE: 'site', PANEL: 'panel' } as const;
const PANEL_PREFIX = '/painel';
const API_PREFIX = '/v1/';
const CONTEXT_TIMEOUT_MS = 3_000;
const SITE_CONFIG_PATH = '/v1/public/site-config';
const SHUTDOWN_TIMEOUT_MS = 10_000;
// Request headers the api must not see from the browser hop; x-real-ip is rewritten from the edge's value.
const HOP_HEADERS = ['host', 'connection', 'keep-alive', 'transfer-encoding', 'upgrade', 'accept-encoding', 'content-length'];

const frontendEnvironment = z.object({
  FRONTEND_ROLE: z.enum([FRONTEND_ROLE.SITE, FRONTEND_ROLE.PANEL]),
  API_INTERNAL_URL: z.string().url(),
  PORT: z.coerce.number().int().positive().default(4100),
  HOST: z.string().min(1).default('0.0.0.0'),
  APP_ENV: z.enum(['development', 'test', 'staging', 'production']).default('production'),
  PUBLIC_BASE_URL: z.string().url().optional(),
  PANEL_ORIGIN: z.string().url().optional(),
  SITE_BASE_PATH: z.string().refine(isValidSiteBasePath).default(DEFAULT_SITE_BASE_PATH),
  STATIC_ROOT: z.string().optional(),
  SENTRY_DSN: z.string().url().optional(),
  SENTRY_ENVIRONMENT: z.string().min(1).optional(),
  RAILWAY_GIT_COMMIT_SHA: z.string().min(1).optional(),
}).parse(process.env);

initErrorTracking({ dsn: frontendEnvironment.SENTRY_DSN, environment: frontendEnvironment.SENTRY_ENVIRONMENT ?? frontendEnvironment.APP_ENV, release: frontendEnvironment.RAILWAY_GIT_COMMIT_SHA, role: `frontend-${frontendEnvironment.FRONTEND_ROLE}` });

const logger = createLogger(`frontend-${frontendEnvironment.FRONTEND_ROLE}`);
const apiBase = frontendEnvironment.API_INTERNAL_URL.replace(/\/$/, '');
const isPanel = frontendEnvironment.FRONTEND_ROLE === FRONTEND_ROLE.PANEL;
const isIndexable = frontendEnvironment.APP_ENV === 'production';
const sitemapPath = `${frontendEnvironment.SITE_BASE_PATH === DEFAULT_SITE_BASE_PATH ? '' : frontendEnvironment.SITE_BASE_PATH}/sitemap.xml`;

async function fetchContext<TValue>(path: string): Promise<TValue | undefined> {
  try {
    const response = await fetch(`${apiBase}${path}`, { signal: AbortSignal.timeout(CONTEXT_TIMEOUT_MS) });
    if (response.status !== 200) return undefined;
    const body = (await response.json()) as { readonly data?: TValue };
    return body.data;
  } catch (error) {
    // Without the context the page still works: the site fetches the same data from /v1 after it loads.
    logger.warn('frontend context unavailable', { path: path.split('?')[0], error: error instanceof Error ? error.message : 'unknown' });
    return undefined;
  }
}

async function loadTenantFavicon(): Promise<TenantMedia | undefined> {
  try {
    const response = await fetch(`${apiBase}${FRONTEND_CONTEXT_PATH.FAVICON}`, { signal: AbortSignal.timeout(CONTEXT_TIMEOUT_MS) });
    if (response.status !== 200) return undefined;
    return { mime: response.headers.get('content-type') ?? 'application/octet-stream', bytes: Buffer.from(await response.arrayBuffer()) };
  } catch {
    return undefined;
  }
}

let siteOrigin: string | undefined;

// The panel frames the site for the live preview; the site's address comes from the api (PUBLIC_BASE_URL there), kept once known.
async function loadPanelFrameOrigins(): Promise<readonly string[]> {
  if (siteOrigin === undefined) {
    const baseUrl = frontendEnvironment.PUBLIC_BASE_URL ?? (await fetchContext<{ readonly publicBaseUrl?: string }>(SITE_CONFIG_PATH))?.publicBaseUrl;
    if (baseUrl) siteOrigin = new URL(baseUrl).origin;
  }
  return siteOrigin === undefined ? [] : [siteOrigin];
}

const serveStatic = createStaticHandler({
  repositoryRoot: frontendEnvironment.STATIC_ROOT ?? resolve(import.meta.dir, '../../..'),
  ...(frontendEnvironment.PUBLIC_BASE_URL ? { publicBaseUrl: frontendEnvironment.PUBLIC_BASE_URL } : {}),
  ...(frontendEnvironment.PANEL_ORIGIN ? { panelOrigin: frontendEnvironment.PANEL_ORIGIN } : {}),
  ...(isPanel ? { loadPanelFrameOrigins } : {}),
  siteBasePath: frontendEnvironment.SITE_BASE_PATH,
  isEnvironmentMarked: frontendEnvironment.APP_ENV !== 'production',
  loadTenantFavicon,
  loadThemeStyles: () => fetchContext<SiteThemeStyles>(FRONTEND_CONTEXT_PATH.THEME),
  loadSiteBootstrap: (locale: SiteLocale) => fetchContext<SiteBootstrap>(`${FRONTEND_CONTEXT_PATH.BOOTSTRAP}?locale=${encodeURIComponent(locale)}`),
  loadLegalDocument: (path: string, locale: SiteLocale) => fetchContext<LegalDocument>(`${FRONTEND_CONTEXT_PATH.LEGAL}?path=${encodeURIComponent(path)}&locale=${encodeURIComponent(locale)}`),
  loadSitePost: (reference: string) => fetchContext<PublicPost>(`${FRONTEND_CONTEXT_PATH.POST}?reference=${encodeURIComponent(reference)}`),
});

function isApiPath(pathname: string): boolean {
  return pathname.startsWith(API_PREFIX) || (!isPanel && pathname === sitemapPath);
}

function isPanelPath(pathname: string): boolean {
  return pathname === PANEL_PREFIX || pathname.startsWith(`${PANEL_PREFIX}/`);
}

async function forwardToApi(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const headers = new Headers(request.headers);
  for (const name of HOP_HEADERS) headers.delete(name);
  headers.set('x-forwarded-host', url.host);
  headers.set('x-forwarded-proto', 'https');
  const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
  try {
    // keepalive: false = a fresh connection per call, so a socket that died after an api deploy is never reused.
    const upstream = await fetchUpstream(`${apiBase}${url.pathname}${url.search}`, {
      method: request.method, headers, body: hasBody ? request.body : undefined, redirect: 'manual', decompress: false, keepalive: false,
      ...(hasBody ? { duplex: 'half' } : {}),
    } as RequestInit, { method: request.method, clientSignal: request.signal });
    return new Response(upstream.body, { status: upstream.status, statusText: upstream.statusText, headers: upstream.headers });
  } catch (error) {
    if (request.signal.aborted) return new Response(null, { status: 499 });
    const isTimeout = error instanceof UpstreamTimeoutError;
    logger.error(isTimeout ? 'api timed out' : 'api unreachable', { error: error instanceof Error ? error.message : 'unknown', path: url.pathname });
    return Response.json({ error: { code: 'API_UNAVAILABLE', message: 'Serviço indisponível. Tente de novo em instantes.' } }, { status: isTimeout ? 504 : 503 });
  }
}

// The panel lives on its own host; links to /painel on the site's host (old bookmarks, e-mails) move there.
function redirectToPanel(url: URL): Response | undefined {
  const panelOrigin = frontendEnvironment.PANEL_ORIGIN;
  if (!panelOrigin || new URL(panelOrigin).host === url.host) return undefined;
  return new Response(null, { status: 301, headers: { location: `${panelOrigin.replace(/\/$/, '')}${url.pathname}${url.search}` } });
}

async function handle(request: Request): Promise<Response> {
  const response = await route(request);
  return isIndexable ? response : withNoindexHeader(response);
}

async function route(request: Request): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname === '/health') return Response.json({ data: { status: 'ok' } });
  const wwwRedirect = redirectWwwHost(request);
  if (wwwRedirect) return wwwRedirect;
  // The panel is never a search result, in any environment.
  if (isPanel && url.pathname === ROBOTS_TXT_PATH) return serveRobotsTxt({ isIndexable: false });
  if (isApiPath(url.pathname)) return forwardToApi(request);
  if (isPanel) {
    if (url.pathname === '/') return Response.redirect(`${PANEL_PREFIX}/`, 302);
    if (!isPanelPath(url.pathname)) return new Response('Not found', { status: 404 });
  } else if (isPanelPath(url.pathname)) {
    const redirect = redirectToPanel(url);
    if (redirect) return redirect;
  }
  return (await serveStatic(request)) ?? new Response('Not found', { status: 404 });
}

const server = Bun.serve({
  port: frontendEnvironment.PORT,
  hostname: frontendEnvironment.HOST,
  // The panel's live updates (server-sent events) pass through this hop; the api sends a heartbeat well inside it.
  idleTimeout: 120,
  development: false,
  maxRequestBodySize: 9 * 1024 * 1024,
  error: () => new Response('Erro interno', { status: 500 }),
  fetch: handle,
});
logger.info('frontend started', { role: frontendEnvironment.FRONTEND_ROLE, port: server.port });

let isShuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (isShuttingDown) return;
  isShuttingDown = true;
  logger.info('shutting down', { signal });
  const forceExit = setTimeout(() => process.exit(1), SHUTDOWN_TIMEOUT_MS);
  await server.stop();
  clearTimeout(forceExit);
  process.exit(0);
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
