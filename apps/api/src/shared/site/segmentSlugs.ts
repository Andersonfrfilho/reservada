// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// No imports: the API validates with it and the panel imports it by relative path (one list, never two copies).

// Addresses the site, the servers or the languages already use: a segment slug can never shadow one of them.
// `reservas` is the legacy site prefix (redirected before the site is served) and `icons` a public asset directory.
export const RESERVED_SEGMENT_SLUGS: ReadonlySet<string> = new Set([
  'produtos', 'detalhe', 'cardapio', 'nossa-historia', 'novidades', 'conta', 'painel', 'links', 'pagar', 'privacidade', 'termos',
  'exclusao-de-dados', 'nao-receber', 'visitas', 'aviso', 'reservas', 'icons', 'en', 'es', 'zh', 'pt', 'pt-br', 'v1', 'api', 'assets', 'admin', 'login', 'health',
  'sitemap', 'robots', 'favicon', 'theme', 'theme-boot', 'sw', 'static', 'media', 'public',
]);

export const SEGMENT_SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])$/;

// The ONE rule for "this segment page is worth indexing": it is on AND lists at least one offer the company sells today.
// The sitemap and the page's own noindex both ask it, so they can never disagree.
export function isSegmentIndexable(segment: { readonly isEnabled: boolean; readonly packageIds: readonly string[] }, offerIds: ReadonlySet<string>): boolean {
  return segment.isEnabled && segment.packageIds.some((id) => offerIds.has(id));
}
