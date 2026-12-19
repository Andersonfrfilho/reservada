// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHash } from 'node:crypto';
import { resolve, sep } from 'node:path';

import type { PublicPost } from '@adatechnology/content-contracts';

import { escapeHtml } from '@/modules/legal/legalMarkdown';
import type { LegalDocument } from '@/modules/legal/legalPageDocument';
import type { TenantMedia } from '@/modules/media/tenantMedia.store';
import { DEFAULT_SITE_BASE_PATH } from '@/modules/site/sitePath';
import { splitLocalePath, type SiteLocale } from '@/shared/i18n/siteLocales';
import { isSegmentIndexable, RESERVED_SEGMENT_SLUGS, SEGMENT_SLUG_PATTERN } from '@/shared/site/segmentSlugs';

import { isEnvironmentFaviconFile, renderEnvironmentFavicon, type EnvironmentFaviconFile } from './environmentFavicon';
import { withSiteBootstrap, type SiteBootstrap } from './siteBootstrap';
import { collectSiteOffers } from './siteSeoOffers';
import { withPrerenderedBody } from './sitePrerender';
import { readSitePageQuery, resolveSitePage, type SitePageQuery } from './siteSeo';
import { buildCjkThemeCss, CJK_THEME_CSS_FILE, withLocaleHead } from './siteLocaleHead';
import { ROBOTS_TXT_PATH, serveRobotsTxt, buildSitemapUrl, withNoindexFollowMeta, withNoindexMeta } from './searchIndexing';
import { isAccountPath, isKnownSitePath } from './siteRoutes';
import { THEME_CSS_FILE, themeStylesVersion, withSiteTheme, type SiteThemeStyles } from './siteThemeInjection';
import { buildPanelContentSecurityPolicy, buildSiteContentSecurityPolicy, PANEL_CONTENT_SECURITY_POLICY, SECURITY_HEADERS } from './securityHeaders.constant';

type StaticMount = {
  readonly prefix: string;
  readonly root: string;
  readonly contentSecurityPolicy: string;
  readonly siteBasePath?: string;
};

const IMMUTABLE_CACHE = 'public, max-age=31536000, immutable';
const SHORT_CACHE = 'public, max-age=300';
const FAVICON_FILE = 'favicon.svg';
const INDEX_FILE = 'index.html';
const NEWS_POST_PATH_PATTERN = /^\/novidades\/([^/]+)$/;
const faviconTags = new WeakMap<TenantMedia, string>();
const TENANT_SVG_CONTENT_SECURITY_POLICY = "default-src 'none'; style-src 'unsafe-inline'; sandbox";

export type StaticHandlerParams = {
  readonly repositoryRoot: string;
  readonly siteBasePath?: string;
  // The company's own tab icon, when it uploaded one; without it the product's default favicon is served.
  readonly loadTenantFavicon?: () => Promise<TenantMedia | undefined>;
  // Outside production the tab icon gets the 🚧 variant (favicon-staging.svg and friends); in production those paths do not exist.
  // The same flag keeps the site out of search engines: robots.txt disallows everything and the HTML carries noindex.
  readonly isEnvironmentMarked?: boolean;
  // Text of a legal page (privacy, terms, data deletion) or the menu head, for a site path without the slash and the language prefix.
  readonly loadLegalDocument?: (path: string, locale: SiteLocale) => Promise<LegalDocument | undefined>;
  // The company's saved colors and fonts, written into the site's first byte and served at /theme.css so the first paint is already themed.
  readonly loadThemeStyles?: () => Promise<SiteThemeStyles | undefined>;
  // The company's public payloads (site-config, site, showcase), written into the site's first byte so the first render already has its identity.
  readonly loadSiteBootstrap?: (locale: SiteLocale) => Promise<SiteBootstrap | undefined>;
  // A published news post by its public address (`<shortId>-<slug>`), so its page opens with the post's own head for crawlers.
  readonly loadSitePost?: (reference: string) => Promise<PublicPost | undefined>;
  // Absolute base for canonical and hreflang links (PUBLIC_BASE_URL); without it they are root-relative.
  readonly publicBaseUrl?: string;
  // The panel's own host (PANEL_ORIGIN), the only other page allowed to frame the site (live preview).
  readonly panelOrigin?: string;
  // Origins the panel may frame (the site on its own host, for the live preview); none = only its own origin.
  readonly loadPanelFrameOrigins?: () => Promise<readonly string[]>;
};

export function createStaticHandler(params: StaticHandlerParams): (request: Request) => Promise<Response | undefined> {
  const panelRoot = resolve(params.repositoryRoot, 'apps/frontend-panel/dist');
  const siteRoot = resolve(params.repositoryRoot, 'apps/frontend-site/dist');
  const siteBasePath = params.siteBasePath ?? DEFAULT_SITE_BASE_PATH;
  const isSiteAtRoot = siteBasePath === DEFAULT_SITE_BASE_PATH;
  const panelMount: StaticMount = { prefix: PANEL_PREFIX, root: panelRoot, contentSecurityPolicy: PANEL_CONTENT_SECURITY_POLICY };
  // At the root the prefix is empty, so every path the other mounts and the API did not claim belongs to the site's SPA.
  const siteMount: StaticMount = { prefix: isSiteAtRoot ? '' : siteBasePath, root: siteRoot, contentSecurityPolicy: buildSiteContentSecurityPolicy({ panelOrigin: params.panelOrigin }), siteBasePath };

  return async (request) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') return undefined;
    const url = new URL(request.url);
    const { pathname } = url;
    if (pathname === ROBOTS_TXT_PATH) {
      return serveRobotsTxt({ isIndexable: params.isEnvironmentMarked !== true, sitemapUrl: buildSitemapUrl({ request, sitemapPath: `${isSiteAtRoot ? '' : siteBasePath}/sitemap.xml` }) });
    }
    const legacyRedirect = redirectLegacySitePath({ url, siteBasePath });
    if (legacyRedirect) return legacyRedirect;
    if (pathname === '/' && !isSiteAtRoot) return Response.redirect(`${siteBasePath}/`, 302);
    if (pathname === '/aviso.js') return serveFile({ path: resolve(siteRoot, 'aviso.js'), cacheControl: SHORT_CACHE, csp: undefined, isCrossOrigin: true });
    if (isUnder(pathname, PANEL_PREFIX)) {
      const frameOrigins = (await params.loadPanelFrameOrigins?.()) ?? [];
      const mount = frameOrigins.length === 0 ? panelMount : { ...panelMount, contentSecurityPolicy: buildPanelContentSecurityPolicy({ frameOrigins }) };
      return serveFromMount({ mount, pathname, request, ...params });
    }
    if (isReservedForApi(pathname) || !isUnder(pathname, siteMount.prefix)) return undefined;
    return serveFromMount({ mount: siteMount, pathname, request, ...params });
  };
}

const PANEL_PREFIX = '/painel';
const LEGACY_SITE_PREFIX = '/reservas';
const API_PREFIX = '/v1';

function isUnder(pathname: string, prefix: string): boolean {
  return prefix === '' || pathname === prefix || pathname.startsWith(`${prefix}/`);
}

function isReservedForApi(pathname: string): boolean {
  return isUnder(pathname, API_PREFIX);
}

// Links already sent (reservation claim, indexed sitemap) used /reservas; they keep working after the site moved.
function redirectLegacySitePath(params: { readonly url: URL; readonly siteBasePath: string }): Response | undefined {
  const { url, siteBasePath } = params;
  if (siteBasePath === LEGACY_SITE_PREFIX || !isUnder(url.pathname, LEGACY_SITE_PREFIX)) return undefined;
  const rest = url.pathname.slice(LEGACY_SITE_PREFIX.length) || '/';
  const target = `${siteBasePath === DEFAULT_SITE_BASE_PATH ? '' : siteBasePath}${rest}${url.search}`;
  return new Response(null, { status: 301, headers: { location: target } });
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
  if (relative === THEME_CSS_FILE && mount.siteBasePath !== undefined) return serveThemeCss({ ...params, csp: mount.contentSecurityPolicy });
  if (relative === CJK_THEME_CSS_FILE && mount.siteBasePath !== undefined) return serveCjkThemeCss({ ...params, csp: mount.contentSecurityPolicy });
  if (relative === FAVICON_FILE) return serveFavicon({ ...params, defaultPath: resolve(mount.root, FAVICON_FILE) });
  if (isEnvironmentFaviconFile(relative)) return serveEnvironmentFavicon({ ...params, file: relative, defaultPath: resolve(mount.root, FAVICON_FILE) });
  const candidate = resolve(mount.root, relative || INDEX_FILE);
  const isInsideRoot = candidate === mount.root || candidate.startsWith(`${mount.root}${sep}`);
  const isAsset = relative.startsWith('assets/');
  if (isInsideRoot && relative && relative !== INDEX_FILE && (await Bun.file(candidate).exists())) {
    return serveFile({ path: candidate, cacheControl: isAsset ? IMMUTABLE_CACHE : SHORT_CACHE, csp: mount.contentSecurityPolicy, isCrossOrigin: false });
  }
  if (isAsset || (relative !== INDEX_FILE && /\.[a-z0-9]{2,5}$/i.test(relative))) return new Response('Not found', { status: 404 });
  const index = resolve(mount.root, INDEX_FILE);
  if (!(await Bun.file(index).exists())) return new Response('Front não compilado. Rode `make build`.', { status: 503 });
  if (mount.siteBasePath === undefined) return serveFile({ path: index, cacheControl: 'no-cache', csp: mount.contentSecurityPolicy, isCrossOrigin: false });
  // `/en/termos` → the English page of `/termos`; the bundle is the same, the language comes from the path.
  const page = splitLocalePath(`/${relative}`);
  const pagePath = page.path.replace(/(.)\/$/, '$1');
  const postReference = NEWS_POST_PATH_PATTERN.exec(pagePath)?.[1];
  const [legal, styles, bootstrap, post] = await Promise.all([
    params.loadLegalDocument?.(pagePath.slice(1), page.locale), params.loadThemeStyles?.(), params.loadSiteBootstrap?.(page.locale),
    postReference === undefined ? undefined : params.loadSitePost?.(postReference),
  ]);
  return serveSiteIndex({
    path: index, siteBasePath: mount.siteBasePath, csp: mount.contentSecurityPolicy, legal, styles, bootstrap, post, isLanding: pagePath === '/',
    isPresetTestingEnabled: params.isEnvironmentMarked === true, isNoindex: params.isEnvironmentMarked === true, locale: page.locale, pagePath, publicBaseUrl: params.publicBaseUrl,
    query: readSitePageQuery(new URL(params.request.url).searchParams),
  });
}

// The bundle is built with base '/', so the deploy's SITE_BASE_PATH is applied here, when the page is served.
type ServeSiteIndexParams = {
  readonly path: string; readonly siteBasePath: string; readonly csp: string; readonly legal?: LegalDocument | undefined; readonly styles?: SiteThemeStyles | undefined;
  readonly bootstrap?: SiteBootstrap | undefined; readonly post?: PublicPost | undefined; readonly isLanding: boolean; readonly isPresetTestingEnabled: boolean; readonly isNoindex: boolean;
  readonly locale: SiteLocale; readonly pagePath: string; readonly publicBaseUrl: string | undefined; readonly query: SitePageQuery;
};

// Per-page SEO only refines the head: a payload it cannot read leaves the page with the company's generic head.
function resolveSitePageSafely(params: Parameters<typeof resolveSitePage>[0]): ReturnType<typeof resolveSitePage> | undefined {
  try {
    return resolveSitePage(params);
  } catch {
    return undefined;
  }
}

// The crawler body is a bonus: if rendering it throws, the page still goes out with the head and the data the SPA needs.
function withPrerenderedBodySafely(params: Parameters<typeof withPrerenderedBody>[0]): string {
  try {
    return withPrerenderedBody(params);
  } catch {
    return params.html;
  }
}

async function serveSiteIndex(params: ServeSiteIndexParams): Promise<Response> {
  const prefix = params.siteBasePath === DEFAULT_SITE_BASE_PATH ? '' : params.siteBasePath;
  const themed = withSiteTheme({
    html: (await Bun.file(params.path).text())
      .replace(/(src|href)="\/(?!\/)/g, `$1="${prefix}/`)
      .replace('<head>', `<head><meta name="site-base-path" content="${params.siteBasePath}" />`),
    styles: params.styles ?? { css: '', isDark: false, hasDarkPalette: false },
    prefix,
    isPresetTestingEnabled: params.isPresetTestingEnabled,
  });
  if (params.legal === undefined && isUnjudgeableSegmentPath(params)) {
    // Shell only: no canonical, no data, noindex in the body, and a 503 with Retry-After so a crawler neither indexes the path nor forgets a good page.
    const unavailable = new Headers(SECURITY_HEADERS);
    unavailable.set('cache-control', 'no-store');
    unavailable.set('retry-after', BOOTSTRAP_RETRY_SECONDS);
    unavailable.set('content-type', 'text/html;charset=utf-8');
    unavailable.set('content-security-policy', params.csp);
    return new Response(withNoindexMeta(themed), { status: 503, headers: unavailable });
  }
  const seoPage = params.bootstrap ? resolveSitePageSafely({ bootstrap: params.bootstrap, locale: params.locale, pagePath: params.pagePath, query: params.query, post: params.post }) : undefined;
  const isMissing = isMissingSitePage({ ...params, seoPage });
  // A segment-shaped address that is off or unknown answers 404 and must not advertise itself as canonical.
  const isMissingSegment = isMissing && params.legal === undefined && SINGLE_LEVEL_PATH.test(params.pagePath) && SEGMENT_SLUG_PATTERN.test(params.pagePath.slice(1)) && !RESERVED_SEGMENT_SLUGS.has(params.pagePath.slice(1));
  const localized = withLocaleHead({ isLinkless: isMissingSegment, html: themed, locale: params.locale, path: seoPage?.canonicalPath ?? params.pagePath, siteBasePath: params.siteBasePath, publicBaseUrl: params.publicBaseUrl ?? params.bootstrap?.config.publicBaseUrl, assetPrefix: prefix });
  const withData = params.bootstrap ? withSiteBootstrap({ html: localized, bootstrap: params.bootstrap, prefix, isLanding: params.isLanding, locale: params.locale, ...(seoPage ? { page: seoPage } : {}) }) : localized;
  const withLegal = withLegalDocument({ html: withData, legal: params.legal });
  const withBody = params.legal || !seoPage || !params.bootstrap ? withLegal : withPrerenderedBodySafely({ html: withLegal, page: seoPage, bootstrap: params.bootstrap, locale: params.locale });
  // A missing page answers 404 (the SPA still draws its shell for the visitor) and stays out of the index; the guest area is never indexed.
  // A segment page with no offer left to list is a thin page: served for whoever has the link, never indexed.
  const isThinSegment = seoPage?.kind === 'segment' && params.bootstrap !== undefined && !isSegmentPageIndexable(params.bootstrap, params.pagePath);
  const html = params.isNoindex || isMissing || isThinSegment ? withNoindexMeta(withBody) : isAccountPath(params.pagePath) ? withNoindexFollowMeta(withBody) : withBody;
  const headers = new Headers(SECURITY_HEADERS);
  headers.set('cache-control', 'no-cache');
  headers.set('content-type', 'text/html;charset=utf-8');
  headers.set('content-security-policy', params.csp);
  return new Response(html, { status: isMissing ? 404 : 200, headers });
}

// Same rule the sitemap uses (`isSegmentIndexable`), fed with the offers the page itself lists.
function isSegmentPageIndexable(bootstrap: SiteBootstrap, pagePath: string): boolean {
  const segment = (bootstrap.site.segments ?? []).find((candidate) => `/${candidate.slug}` === pagePath);
  return segment !== undefined && isSegmentIndexable({ isEnabled: true, packageIds: segment.packageIds }, new Set(collectSiteOffers(bootstrap).map((offer) => offer.id)));
}

// Without the bootstrap the segment slugs are unknown: a path shaped like one gets a 503 (neither indexed nor dropped from the index); any other path is judged as before.
function isUnjudgeableSegmentPath(params: ServeSiteIndexParams): boolean {
  if (params.bootstrap !== undefined || !SINGLE_LEVEL_PATH.test(params.pagePath)) return false;
  const slug = params.pagePath.slice(1);
  return SEGMENT_SLUG_PATTERN.test(slug) && !RESERVED_SEGMENT_SLUGS.has(slug);
}

const SINGLE_LEVEL_PATH = /^\/[^/]+$/;
const BOOTSTRAP_RETRY_SECONDS = '120';

// Unknown path or unknown offer in /detalhe. News posts are not judged here: a lookup that fails looks the same as a post that is gone. Only judged when the data to judge it was loaded,
// so a failure to load the bootstrap or the post never turns a good page into a 404.
function isMissingSitePage(params: ServeSiteIndexParams & { readonly seoPage: ReturnType<typeof resolveSitePage> | undefined }): boolean {
  if (!isKnownSitePath(params.pagePath, (params.bootstrap?.site.segments ?? []).map((segment) => `/${segment.slug}`))) return true;
  if (params.pagePath === '/detalhe') return params.seoPage !== undefined && params.seoPage.kind === 'other';
  return false;
}

async function serveThemeCss(params: StaticHandlerParams & { readonly request: Request; readonly csp: string }): Promise<Response> {
  const styles = await params.loadThemeStyles?.();
  const headers = new Headers(SECURITY_HEADERS);
  headers.set('cache-control', 'no-cache');
  headers.set('etag', `"theme-${styles ? themeStylesVersion(styles) : 'none'}"`);
  headers.set('content-security-policy', params.csp);
  if (params.request.headers.get('if-none-match') === headers.get('etag')) return new Response(null, { status: 304, headers });
  headers.set('content-type', 'text/css;charset=utf-8');
  return new Response(styles?.css ?? '', { headers });
}

async function serveCjkThemeCss(params: StaticHandlerParams & { readonly csp: string }): Promise<Response> {
  const styles = await params.loadThemeStyles?.();
  const headers = new Headers(SECURITY_HEADERS);
  headers.set('cache-control', 'no-cache');
  headers.set('content-security-policy', params.csp);
  headers.set('content-type', 'text/css;charset=utf-8');
  return new Response(buildCjkThemeCss(styles?.fontFamilies), { headers });
}

function withLegalDocument(params: { readonly html: string; readonly legal: LegalDocument | undefined }): string {
  const { legal } = params;
  if (!legal) return params.html;
  return params.html
    .replace(/<title>[^<]*<\/title>/, () => `<title>${escapeHtml(legal.title)}</title>`)
    .replace(/<meta name="description" content="[^"]*" \/>/, () => `<meta name="description" content="${escapeHtml(legal.description)}" />`)
    .replace(/<meta property="og:title" content="[^"]*" \/>/, () => `<meta property="og:title" content="${escapeHtml(legal.title)}" />`)
    .replace(/<meta property="og:description" content="[^"]*" \/>/, () => `<meta property="og:description" content="${escapeHtml(legal.description)}" />`)
    .replace('<div id="root"></div>', (root) => (legal.bodyHtml === '' ? root : `<div id="root">${legal.bodyHtml}</div>`));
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
  headers.set('content-type', icon.mime);
  if (icon.mime === 'image/svg+xml') headers.set('content-security-policy', TENANT_SVG_CONTENT_SECURITY_POLICY);
  return new Response(new Uint8Array(icon.bytes), { headers });
}

async function serveEnvironmentFavicon(params: StaticHandlerParams & { readonly file: EnvironmentFaviconFile; readonly defaultPath: string; readonly request: Request }): Promise<Response> {
  if (!params.isEnvironmentMarked) return new Response('Not found', { status: 404 });
  const tenantFavicon = await params.loadTenantFavicon?.();
  const defaultFile = Bun.file(params.defaultPath);
  if (!tenantFavicon && !(await defaultFile.exists())) return new Response('Not found', { status: 404 });
  const icon = tenantFavicon ?? { mime: 'image/svg+xml', bytes: Buffer.from(await defaultFile.arrayBuffer()) };
  const rendered = await renderEnvironmentFavicon({ icon, file: params.file });
  const headers = new Headers(SECURITY_HEADERS);
  headers.set('cache-control', SHORT_CACHE);
  headers.set('etag', `"env-${createHash('sha256').update(rendered.bytes).digest('hex').slice(0, 32)}"`);
  if (params.request.headers.get('if-none-match') === headers.get('etag')) return new Response(null, { status: 304, headers });
  headers.set('content-type', rendered.mime);
  headers.set('content-security-policy', TENANT_SVG_CONTENT_SECURITY_POLICY);
  return new Response(new Uint8Array(rendered.bytes), { headers });
}
