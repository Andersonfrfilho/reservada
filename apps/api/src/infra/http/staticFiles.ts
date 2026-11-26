// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHash } from 'node:crypto';
import { resolve, sep } from 'node:path';

import type { TenantMedia } from '@/modules/media/tenantMedia.store';

import { PANEL_CONTENT_SECURITY_POLICY, SECURITY_HEADERS, SITE_CONTENT_SECURITY_POLICY } from './securityHeaders.constant';
import { STAGING_FAVICON_CONTENT_SECURITY_POLICY, buildStagingFavicon } from './stagingFavicon';

type StaticMount = {
  readonly prefix: string;
  readonly root: string;
  readonly contentSecurityPolicy: string;
};

const IMMUTABLE_CACHE = 'public, max-age=31536000, immutable';
const SHORT_CACHE = 'public, max-age=300';
const FAVICON_FILE = 'favicon.svg';
const faviconTags = new WeakMap<TenantMedia, string>();
const TENANT_SVG_CONTENT_SECURITY_POLICY = "default-src 'none'; style-src 'unsafe-inline'; sandbox";

export type StaticHandlerParams = {
  readonly repositoryRoot: string;
  readonly isProduction: boolean;
  // The company's own tab icon, when it uploaded one; without it the product's default favicon is served.
  readonly loadTenantFavicon?: () => Promise<TenantMedia | undefined>;
};

export function createStaticHandler(params: StaticHandlerParams): (request: Request) => Promise<Response | undefined> {
  const panelRoot = resolve(params.repositoryRoot, 'apps/frontend-panel/dist');
  const siteRoot = resolve(params.repositoryRoot, 'apps/frontend-site/dist');
  const mounts: StaticMount[] = [
    { prefix: '/painel', root: panelRoot, contentSecurityPolicy: PANEL_CONTENT_SECURITY_POLICY },
    { prefix: '/reservas', root: siteRoot, contentSecurityPolicy: SITE_CONTENT_SECURITY_POLICY },
  ];

  return async (request) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') return undefined;
    const { pathname } = new URL(request.url);
    if (pathname === '/') return Response.redirect('/reservas/', 302);
    if (pathname === '/aviso.js') return serveFile({ path: resolve(siteRoot, 'aviso.js'), cacheControl: SHORT_CACHE, csp: undefined, isCrossOrigin: true });
    const mount = mounts.find((candidate) => pathname === candidate.prefix || pathname.startsWith(`${candidate.prefix}/`));
    if (!mount) return undefined;
    return serveFromMount({ mount, pathname, request, ...params });
  };
}

async function serveFromMount(params: { readonly mount: StaticMount; readonly pathname: string; readonly request: Request } & StaticHandlerParams): Promise<Response> {
  const { mount } = params;
  if (params.pathname === mount.prefix) return Response.redirect(`${mount.prefix}/`, 301);
  let relative: string;
  try {
    relative = decodeURIComponent(params.pathname.slice(mount.prefix.length + 1));
  } catch {
    return new Response('Not found', { status: 404 });
  }
  if (relative === FAVICON_FILE) return serveFavicon({ ...params, defaultPath: resolve(mount.root, FAVICON_FILE) });
  const candidate = resolve(mount.root, relative || 'index.html');
  const isInsideRoot = candidate === mount.root || candidate.startsWith(`${mount.root}${sep}`);
  const isAsset = relative.startsWith('assets/');
  if (isInsideRoot && relative && (await Bun.file(candidate).exists())) {
    return serveFile({ path: candidate, cacheControl: isAsset ? IMMUTABLE_CACHE : SHORT_CACHE, csp: mount.contentSecurityPolicy, isCrossOrigin: false });
  }
  if (isAsset || /\.[a-z0-9]{2,5}$/i.test(relative)) return new Response('Not found', { status: 404 });
  const index = resolve(mount.root, 'index.html');
  if (!(await Bun.file(index).exists())) return new Response('Front não compilado. Rode `make build`.', { status: 503 });
  return serveFile({ path: index, cacheControl: 'no-cache', csp: mount.contentSecurityPolicy, isCrossOrigin: false });
}

async function serveFile(params: { path: string; cacheControl: string; csp: string | undefined; isCrossOrigin: boolean }): Promise<Response> {
  const file = Bun.file(params.path);
  if (!(await file.exists())) return new Response('Not found', { status: 404 });
  const headers = new Headers(SECURITY_HEADERS);
  headers.set('cache-control', params.cacheControl);
  headers.set('content-type', file.type);
  if (params.csp) headers.set('content-security-policy', params.csp);
  if (params.isCrossOrigin) {
    headers.set('access-control-allow-origin', '*');
    headers.set('cross-origin-resource-policy', 'cross-origin');
  }
  return new Response(file, { headers });
}

function tagOf(icon: TenantMedia): string {
  const known = faviconTags.get(icon);
  if (known) return known;
  const tag = `"${createHash('sha256').update(icon.mime).update(icon.bytes).digest('hex').slice(0, 32)}"`;
  faviconTags.set(icon, tag);
  return tag;
}

async function serveFavicon(params: StaticHandlerParams & { readonly defaultPath: string; readonly request: Request }): Promise<Response> {
  const tenantFavicon = await params.loadTenantFavicon?.();
  const defaultFile = Bun.file(params.defaultPath);
  if (!tenantFavicon && !(await defaultFile.exists())) return new Response('Not found', { status: 404 });
  const icon = tenantFavicon ?? { mime: 'image/svg+xml', bytes: new Uint8Array(await defaultFile.arrayBuffer()) };
  const headers = new Headers(SECURITY_HEADERS);
  headers.set('cache-control', SHORT_CACHE);
  headers.set('etag', tenantFavicon ? tagOf(tenantFavicon) : `W/"${defaultFile.size}-${defaultFile.lastModified}"`);
  if (params.request.headers.get('if-none-match') === headers.get('etag')) return new Response(null, { status: 304, headers });
  if (!params.isProduction) {
    headers.set('content-type', 'image/svg+xml');
    headers.set('content-security-policy', STAGING_FAVICON_CONTENT_SECURITY_POLICY);
    return new Response(buildStagingFavicon(icon), { headers });
  }
  headers.set('content-type', icon.mime);
  if (icon.mime === 'image/svg+xml') headers.set('content-security-policy', TENANT_SVG_CONTENT_SECURITY_POLICY);
  return new Response(new Uint8Array(icon.bytes), { headers });
}
