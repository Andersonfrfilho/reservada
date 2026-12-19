// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Which addresses of the site exist. The SPA answers every path with the same shell, so without this a mistyped or removed
// address is a 200 with the home page: search engines report it as a soft 404 and as a duplicate of the home page.

// Pages below the site base and the language prefix. `/novidades/<post>` is checked apart, against the published posts.
const SITE_PAGE_PATHS: ReadonlySet<string> = new Set([
  '/', '/produtos', '/detalhe', '/nossa-historia', '/privacidade', '/termos', '/exclusao-de-dados', '/novidades', '/cardapio', '/links',
]);
const ACCOUNT_PREFIX = '/conta';
const NEWS_POST_PATTERN = /^\/novidades\/[^/]+$/;

export function isKnownSitePath(pagePath: string, segmentPaths: readonly string[] = []): boolean {
  return SITE_PAGE_PATHS.has(pagePath) || segmentPaths.includes(pagePath) || isAccountPath(pagePath) || NEWS_POST_PATTERN.test(pagePath);
}

// The guest area (login, e-mail confirmation, password reset) is for people: it must never show up in search results.
export function isAccountPath(pagePath: string): boolean {
  return pagePath === ACCOUNT_PREFIX || pagePath.startsWith(`${ACCOUNT_PREFIX}/`);
}
