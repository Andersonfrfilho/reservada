// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { readSiteBootstrap } from './siteBootstrap';

const TENANT_SLUG_PATTERN = /^[a-z0-9-]{1,64}$/;
const SITE_CONFIG_PATH = '/v1/public/site-config';

export type SiteConfig = { readonly tenantSlug: string; readonly environment: 'staging' | 'production' | 'development'; readonly basePath: string; readonly sentryDsn?: string | null; readonly panelOrigin?: string | null; readonly captchaSiteKey?: string | null };

let siteConfigPromise: Promise<SiteConfig> | undefined;

// One request per page load: the deploy tells the site which company it serves; nothing about it lives in the bundle.
export function fetchSiteConfig(): Promise<SiteConfig> {
  const bootstrapped = readSiteBootstrap();
  if (bootstrapped) return Promise.resolve(bootstrapped.config);
  siteConfigPromise ??= fetch(SITE_CONFIG_PATH)
    .then(async (response) => {
      if (!response.ok) throw new Error(`site-config responded ${response.status}`);
      return ((await response.json()) as { readonly data: SiteConfig }).data;
    })
    .catch((error: unknown) => {
      siteConfigPromise = undefined;
      throw error;
    });
  return siteConfigPromise;
}

export async function resolveTenantSlug(search: string = window.location.search): Promise<string> {
  const requested = new URLSearchParams(search).get('tenant');
  if (requested !== null && TENANT_SLUG_PATTERN.test(requested)) return requested;
  return (await fetchSiteConfig()).tenantSlug;
}
