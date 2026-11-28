// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
const LEGACY_SITE_PREFIX = '/reservas';

type ToInternalPathParams = {
  readonly url: string;
  readonly origin: string;
  readonly basename: string;
};

// A link to this same site becomes an in-app route (no page reload); anything else stays a normal link.
export function toInternalPath({ url, origin, basename }: ToInternalPathParams): string | undefined {
  let parsed: URL;
  try { parsed = new URL(url.trim(), origin); } catch { return undefined; }
  if (parsed.origin !== origin) return undefined;
  let path = parsed.pathname;
  if (basename !== '/' && (path === basename || path.startsWith(`${basename}/`))) path = path.slice(basename.length) || '/';
  if (path === LEGACY_SITE_PREFIX || path.startsWith(`${LEGACY_SITE_PREFIX}/`)) path = path.slice(LEGACY_SITE_PREFIX.length) || '/';
  return `${path}${parsed.search}${parsed.hash}`;
}
