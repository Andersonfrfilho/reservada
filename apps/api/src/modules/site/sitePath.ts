// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export const DEFAULT_SITE_BASE_PATH = '/';

// '/' keeps the site at the root; any other base prefixes every site path ('/reservas' + '/produtos').
export function joinSitePath(params: { readonly basePath: string; readonly path: string }): string {
  if (params.basePath === DEFAULT_SITE_BASE_PATH) return params.path;
  return params.path === '/' ? `${params.basePath}/` : `${params.basePath}${params.path}`;
}

export function isValidSiteBasePath(value: string): boolean {
  if (!value.startsWith('/')) return false;
  if (value !== DEFAULT_SITE_BASE_PATH && value.endsWith('/')) return false;
  return !value.split('/').includes('..');
}
