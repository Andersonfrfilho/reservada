// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ShowcaseData, SiteData } from '../api/types';

import type { SiteConfig } from './tenant';

const BOOTSTRAP_ELEMENT_ID = 'site-bootstrap';
const TENANT_PARAM = 'tenant';

export type SiteBootstrap = { readonly config: SiteConfig; readonly site: SiteData; readonly showcase?: ShowcaseData };

let cached: SiteBootstrap | undefined | null = null;

function parse(): SiteBootstrap | undefined {
  const text = document.getElementById(BOOTSTRAP_ELEMENT_ID)?.textContent;
  if (!text) return undefined;
  try {
    const value = JSON.parse(text) as SiteBootstrap;
    return value.config && value.site ? value : undefined;
  } catch {
    return undefined;
  }
}

// What the server wrote into the page (the company's site-config, site and showcase); undefined on the dev server or when ?tenant= asks for another company.
export function readSiteBootstrap(): SiteBootstrap | undefined {
  if (cached === null) cached = parse();
  if (cached === undefined) return undefined;
  const requested = new URLSearchParams(window.location.search).get(TENANT_PARAM);
  return requested !== null && requested !== cached.config.tenantSlug ? undefined : cached;
}
