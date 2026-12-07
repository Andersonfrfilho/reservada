// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Only production is indexed by search engines; any other environment answers robots Disallow, noindex headers and meta.

export const ROBOTS_TXT_PATH = '/robots.txt';
export const ROBOTS_HEADER = 'x-robots-tag';
export const NOINDEX_DIRECTIVE = 'noindex, nofollow';
const NOINDEX_META = `<meta name="robots" content="${NOINDEX_DIRECTIVE}" />`;
// Pages that exist for people but must stay out of search results; their links may still be followed.
const NOINDEX_FOLLOW_META = '<meta name="robots" content="noindex, follow" />';
const ROBOTS_CACHE_CONTROL = 'public, max-age=300';

export type RobotsTxtParams = {
  readonly isIndexable: boolean;
  // Absolute sitemap address, listed only when the host is indexable.
  readonly sitemapUrl?: string;
};

export function buildRobotsTxt(params: RobotsTxtParams): string {
  if (!params.isIndexable) return 'User-agent: *\nDisallow: /\n';
  const sitemapLine = params.sitemapUrl ? `Sitemap: ${params.sitemapUrl}\n` : '';
  return `User-agent: *\nAllow: /\n${sitemapLine}`;
}

export function serveRobotsTxt(params: RobotsTxtParams): Response {
  return new Response(buildRobotsTxt(params), {
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': ROBOTS_CACHE_CONTROL },
  });
}

// The address search engines see: the edge keeps the public host, and every public address is https.
export function buildSitemapUrl(params: { readonly request: Request; readonly sitemapPath: string }): string {
  return `https://${new URL(params.request.url).host}${params.sitemapPath}`;
}

export function withNoindexMeta(html: string): string {
  return html.replace('<head>', `<head>${NOINDEX_META}`);
}

// Copies the response because headers of redirects and proxied responses are immutable.
export function withNoindexHeader(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.set(ROBOTS_HEADER, NOINDEX_DIRECTIVE);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export function withNoindexFollowMeta(html: string): string {
  return html.replace('<head>', `<head>${NOINDEX_FOLLOW_META}`);
}
