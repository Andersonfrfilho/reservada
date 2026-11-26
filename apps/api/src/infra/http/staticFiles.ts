// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { resolve, sep } from 'node:path';

import { PANEL_CONTENT_SECURITY_POLICY, SECURITY_HEADERS, SITE_CONTENT_SECURITY_POLICY } from './securityHeaders.constant';

type StaticMount = {
  readonly prefix: string;
  readonly root: string;
  readonly contentSecurityPolicy: string;
};

const IMMUTABLE_CACHE = 'public, max-age=31536000, immutable';
const SHORT_CACHE = 'public, max-age=300';
/** Fora de produção a aba e os logos levam o 🚧: mesma imagem Docker, então a troca é na hora de servir. */
const STAGING_FILE_BY_NAME: Readonly<Record<string, string>> = {
  'favicon.svg': 'favicon-staging.svg',
  'logo-veinha.svg': 'logo-veinha-staging.svg',
  'logo-veinha-mark.svg': 'logo-veinha-mark-staging.svg',
  'logo-veinha-light.svg': 'logo-veinha-light-staging.svg',
};

export function createStaticHandler(params: {
  readonly repositoryRoot: string;
  readonly isProduction: boolean;
}): (request: Request) => Promise<Response | undefined> {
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
    return serveFromMount({ mount, pathname, isProduction: params.isProduction });
  };
}

function resolveEnvironmentFile(params: { readonly relative: string; readonly isProduction: boolean }): string {
  if (params.isProduction) return params.relative;
  const separatorIndex = params.relative.lastIndexOf('/');
  const directory = params.relative.slice(0, separatorIndex + 1);
  const stagingName = STAGING_FILE_BY_NAME[params.relative.slice(separatorIndex + 1)];
  return stagingName ? `${directory}${stagingName}` : params.relative;
}

async function serveFromMount(params: { readonly mount: StaticMount; readonly pathname: string; readonly isProduction: boolean }): Promise<Response> {
  const { mount } = params;
  if (params.pathname === mount.prefix) return Response.redirect(`${mount.prefix}/`, 301);
  let relative: string;
  let requested: string;
  try {
    requested = decodeURIComponent(params.pathname.slice(mount.prefix.length + 1));
    relative = resolveEnvironmentFile({ relative: requested, isProduction: params.isProduction });
  } catch {
    return new Response('Not found', { status: 404 });
  }
  const candidate = resolve(mount.root, relative || 'index.html');
  const isInsideRoot = candidate === mount.root || candidate.startsWith(`${mount.root}${sep}`);
  const isAsset = relative.startsWith('assets/') && relative === requested;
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
