// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState } from 'react';

const SITE_CONFIG_PATH = '/v1/public/site-config';

type PublicSiteConfig = { readonly publicBaseUrl?: string; readonly basePath?: string };

export type PublicSiteAddress = {
  // Where the site lives (site-config.publicBaseUrl = PUBLIC_BASE_URL); the panel is on its own host, so never assume its origin.
  readonly baseUrl: string;
  readonly origin: string;
  readonly basePath: string;
  readonly isLoaded: boolean;
};

export function joinSiteAddress(address: PublicSiteAddress, path: string): string {
  const prefix = address.basePath === '/' ? '' : address.basePath;
  return `${address.baseUrl}${prefix}${path}`;
}

// The panel's own origin is only the stand-in while site-config loads (or when it fails, as on the single-service dev server).
export function usePublicSiteAddress(): PublicSiteAddress {
  const [address, setAddress] = useState<PublicSiteAddress>(() => ({ baseUrl: window.location.origin, origin: window.location.origin, basePath: '/', isLoaded: false }));
  useEffect(() => {
    let isActive = true;
    fetch(SITE_CONFIG_PATH, { cache: 'no-cache' })
      .then((response) => (response.ok ? response.json() : undefined))
      .then((body: { data?: PublicSiteConfig } | undefined) => {
        if (!isActive) return;
        const baseUrl = body?.data?.publicBaseUrl?.replace(/\/$/, '');
        setAddress((current) => (baseUrl ? { baseUrl, origin: new URL(baseUrl).origin, basePath: body?.data?.basePath ?? '/', isLoaded: true } : { ...current, isLoaded: true }));
      })
      .catch(() => { if (isActive) setAddress((current) => ({ ...current, isLoaded: true })); });
    return () => { isActive = false; };
  }, []);
  return address;
}
