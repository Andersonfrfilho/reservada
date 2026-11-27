// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { applyTheme, type RuntimeTheme } from './applyTheme';
import { applyTabIcons } from './tabIcons';

export type BrandVariant = 'logo' | 'mark' | 'light';

type SiteConfig = { readonly tenantSlug: string; readonly environment: string };
type PublicSite = { readonly name: string; readonly brand: Readonly<Record<'logoUrl' | 'markUrl' | 'lightUrl' | 'faviconUrl', string | null>>; readonly theme?: RuntimeTheme };

export type TenantBrand = {
  readonly name: string;
  readonly environment: string;
  readonly urlOf: (variant: BrandVariant) => string;
  readonly reload: () => void;
};

export const DEFAULT_BRAND_NAME = 'Reservada';
const DEFAULT_URLS: Readonly<Record<BrandVariant, string>> = {
  logo: '/painel/assets/logo.svg', mark: '/painel/assets/logo-mark.svg', light: '/painel/assets/logo-light.svg',
};
const FALLBACK_BRAND: TenantBrand = { name: DEFAULT_BRAND_NAME, environment: 'production', urlOf: (variant) => DEFAULT_URLS[variant], reload: () => undefined };

const DEFAULT_FAVICON_URL = '/painel/favicon.svg';
const PANEL_ASSET_PREFIX = '/painel/';

const TenantBrandContext = createContext<TenantBrand>(FALLBACK_BRAND);

async function fetchPublicData<TData>(path: string): Promise<TData> {
  const response = await fetch(path, { cache: 'no-cache' });
  if (!response.ok) throw new Error(`${path} responded ${response.status}`);
  return ((await response.json()) as { data: TData }).data;
}

// Before the data arrives (or if it fails) the panel shows the product's own name and brand: never empty, never another company's.
export function TenantBrandProvider({ children }: { children: ReactNode }): ReactNode {
  const [loaded, setLoaded] = useState<{ readonly site: PublicSite; readonly environment: string } | undefined>(undefined);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((current) => current + 1), []);

  useEffect(() => {
    let isActive = true;
    fetchPublicData<SiteConfig>('/v1/public/site-config')
      .then(async (config) => ({ site: await fetchPublicData<PublicSite>(`/v1/public/${config.tenantSlug}/site`), environment: config.environment }))
      .then((result) => { if (isActive) setLoaded(result); })
      .catch(() => undefined);
    return () => { isActive = false; };
  }, [version]);

  const value = useMemo<TenantBrand>(() => {
    if (!loaded) return { ...FALLBACK_BRAND, reload };
    const tenantUrls: Record<BrandVariant, string | null> = { logo: loaded.site.brand.logoUrl, mark: loaded.site.brand.markUrl, light: loaded.site.brand.lightUrl };
    return { name: loaded.site.name, environment: loaded.environment, urlOf: (variant) => tenantUrls[variant] ?? DEFAULT_URLS[variant], reload };
  }, [loaded, reload]);

  useEffect(() => { document.title = `${value.name} · Painel`; }, [value.name]);

  const theme = loaded?.site.theme;
  useEffect(() => { applyTheme(theme); }, [theme]);

  const faviconUrl = loaded?.site.brand.faviconUrl ?? null;
  const isEnvironmentMarked = loaded !== undefined && loaded.environment !== 'production';
  useEffect(() => {
    applyTabIcons({ faviconUrl: faviconUrl ?? DEFAULT_FAVICON_URL, isEnvironmentMarked, assetPrefix: PANEL_ASSET_PREFIX });
  }, [faviconUrl, isEnvironmentMarked]);

  return <TenantBrandContext.Provider value={value}>{children}</TenantBrandContext.Provider>;
}

export function useTenantBrand(): TenantBrand {
  return useContext(TenantBrandContext);
}
