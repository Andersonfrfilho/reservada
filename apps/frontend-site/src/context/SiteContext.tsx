// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

import { describeError } from '../api/ApiError';
import { publicApi } from '../api/publicApi';
import type { SiteData, SitePresentation } from '../api/types';
import { applyTheme } from '../lib/applyTheme';
import { applyTabIcons } from '../lib/tabIcons';
import { DEFAULT_SITE_NAME, SITE_ASSET_PREFIX } from '../lib/constants';
import { readSiteBootstrap } from '../lib/siteBootstrap';
import { fetchSiteConfig, type SiteConfig } from '../lib/tenant';
import { usePreviewedSite } from '../preview/usePreviewedSite';

type SiteState =
  | { readonly status: 'loading' }
  | { readonly status: 'error'; readonly message: string }
  | { readonly status: 'ready'; readonly site: SiteData; readonly environment: SiteConfig['environment'] };

const SiteContext = createContext<SiteState>({ status: 'loading' });

function initialSiteState(): SiteState {
  const bootstrap = readSiteBootstrap();
  return bootstrap ? { status: 'ready', site: bootstrap.site, environment: bootstrap.config.environment } : { status: 'loading' };
}

function isSameData(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

export function SiteProvider({ children }: { children: ReactNode }): ReactNode {
  const [state, setState] = useState<SiteState>(initialSiteState);

  useEffect(() => {
    let isActive = true;
    const hasBootstrap = readSiteBootstrap() !== undefined;
    Promise.all([publicApi.fetchSite(), fetchSiteConfig()])
      .then(([site, config]) => {
        if (isActive) setState((current) => (current.status === 'ready' && isSameData(current.site, site) ? current : { status: 'ready', site, environment: config.environment }));
      })
      .catch((error: unknown) => {
        // The page already shows the company: a failed refresh keeps it instead of replacing it with an error.
        if (isActive && !hasBootstrap) setState({ status: 'error', message: describeError(error) });
      });
    return () => {
      isActive = false;
    };
  }, []);

  const theme = state.status === 'ready' ? state.site.theme : undefined;
  // While loading there is no theme yet: the first paint already has the saved one, so nothing is cleared.
  useEffect(() => { if (theme) applyTheme(theme); }, [theme]);

  const faviconUrl = state.status === 'ready' ? state.site.brand.faviconUrl : null;
  const isEnvironmentMarked = state.status === 'ready' && state.environment !== 'production';
  useEffect(() => {
    applyTabIcons({ faviconUrl, isEnvironmentMarked, assetPrefix: SITE_ASSET_PREFIX });
  }, [faviconUrl, isEnvironmentMarked]);

  // The panel's preview asks for a reload after a photo changes: the data is fetched again in place, the page (and its scroll) stays.
  const reloadSite = useCallback((): void => {
    publicApi.fetchSite().then((site) => setState((current) => (current.status === 'ready' ? { ...current, site } : current))).catch(() => undefined);
  }, []);
  const previewedSite = usePreviewedSite(state.status === 'ready' ? state.site : undefined, reloadSite);
  const effectiveState: SiteState = state.status === 'ready' && previewedSite !== undefined ? { ...state, site: previewedSite } : state;

  return <SiteContext.Provider value={effectiveState}>{children}</SiteContext.Provider>;
}

export function useSite(): SiteState {
  return useContext(SiteContext);
}

export type SiteIdentity = {
  readonly name: string;
  readonly tagline: string;
  readonly cityLabel: string;
  readonly regionLabel: string;
  readonly placeLabel: string;
};

// Name, tagline and place come from the tenant; before the site loads (or if it fails) the name is the product's and the rest is empty.
export function useSiteIdentity(): SiteIdentity {
  const state = useSite();
  if (state.status !== 'ready') return { name: DEFAULT_SITE_NAME, tagline: '', cityLabel: '', regionLabel: '', placeLabel: '' };
  const { name, tagline, cityLabel, regionLabel } = state.site;
  return { name, tagline, cityLabel, regionLabel, placeLabel: [cityLabel, regionLabel].filter((part) => part !== '').join(' · ') };
}

// The company's name comes from the tenant; until the site loads (or if it fails) the page says "Reservada".
export function useSiteName(): string {
  const state = useSite();
  return state.status === 'ready' ? state.site.name : DEFAULT_SITE_NAME;
}

export type BrandVariant = 'logo' | 'mark' | 'light';
export type SiteBrandAssets = { readonly urlOf: (variant: BrandVariant) => string };

// The company's logo for the slot, or the product's default asset.
export function useSiteBrand(): SiteBrandAssets {
  const state = useSite();
  const base = SITE_ASSET_PREFIX;
  const defaults: Record<BrandVariant, string> = { logo: `${base}logo.svg`, mark: `${base}logo-mark.svg`, light: `${base}logo-light.svg` };
  if (state.status !== 'ready') return { urlOf: (variant) => defaults[variant] };
  const { brand } = state.site;
  const tenantUrls: Record<BrandVariant, string | null> = { logo: brand.logoUrl, mark: brand.markUrl, light: brand.lightUrl };
  const lightUrl = tenantUrls.light ?? tenantUrls.logo;
  // The light version only when the company registered one; otherwise its own logo, never a generated variant.
  return { urlOf: (variant) => (variant === 'light' ? lightUrl : tenantUrls[variant]) ?? defaults[variant] };
}

// Photos the company uploaded; empty lists mean the blocks that need them are not drawn (never another company's picture).
export function useSitePhotos(): SiteData['photos'] {
  const state = useSite();
  return state.status === 'ready' ? state.site.photos : { hero: [], gallery: [], restaurant: [], common: [] };
}

const EMPTY_PRESENTATION: SitePresentation = {
  about: { isEnabled: false, title: '', summary: '', body: '' },
  restaurant: { title: '', headline: '', summary: '', hours: [], highlights: [], amenities: [], openToVisitors: false },
  values: [],
  heroHighlights: [],
  stay: { checkIn: '', checkOut: '', breakfast: '', notice: '' },
  eventSpace: { hours: '', eyebrow: '', title: '', subtitle: '', spaces: [], highlights: [], ctaLabel: '', ctaHelp: '', packagesTitle: '', isVisitRequestEnabled: true },
  lodging: { title: '' },
  news: { title: '', hasPosts: true },
  gallery: { title: '' },
  paymentMethods: [],
  segments: [],
};

// Public table booking is on unless the company turned it off (hosted guests then order meals from the guest area).
export function useIsTableBookingPublic(): boolean {
  const state = useSite();
  return state.status === 'ready' && state.site.tableBooking?.isPublicEnabled !== false;
}

// The "Surpresa de boas-vindas" questions are asked unless the company turned them off.
export function useIsWelcomeSurpriseEnabled(): boolean {
  const state = useSite();
  return state.status !== 'ready' || state.site.welcomeSurprise?.isEnabled !== false;
}

// "Ainda não sei" is offered in the package choice unless the company turned it off.
export function useIsUndecidedPackageAllowed(): boolean {
  const state = useSite();
  return state.status !== 'ready' || state.site.packageChoice?.isUndecidedAllowed !== false;
}

// The robot chat on the site (and in the guest area) is off unless the company turned it on; with it on, the chat replaces the WhatsApp button.
export function useIsSiteChatEnabled(): boolean {
  const state = useSite();
  return state.status === 'ready' && state.site.siteChat?.isEnabled === true;
}

// The company holds the dates and charges a deposit when a lodging request is sent (paid pre-booking).
export function useIsPrepaidBooking(): boolean {
  const state = useSite();
  return state.status === 'ready' && state.site.booking?.isPrepaidEnabled === true;
}

// The guest may pay the dishes of an advance order online (Pix or card): the company charges online and did not turn it off in Empresa > Reservas.
export function useIsOrderPaymentOnline(): boolean {
  const state = useSite();
  return state.status === 'ready' && state.site.booking?.isPrepaidEnabled === true && state.site.booking.isOrderPaymentEnabled !== false;
}

// With one payment of the whole total, the summary shows only the total unless the company asked for the "paid now" and deadline lines too.
export function useIsPaymentDetailInSummary(): boolean {
  const state = useSite();
  return state.status === 'ready' && state.site.booking?.isPaymentDetailInSummary === true;
}

// Blocks the company filled in (restaurant details, values, stay and event hours); empty ones are not drawn.
export function useSitePresentation(): SitePresentation {
  const state = useSite();
  return state.status === 'ready' ? state.site : EMPTY_PRESENTATION;
}
