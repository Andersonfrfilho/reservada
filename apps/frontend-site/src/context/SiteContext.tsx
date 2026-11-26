// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

import { describeError } from '../api/ApiError';
import { publicApi } from '../api/publicApi';
import type { SiteData } from '../api/types';
import { DEFAULT_SITE_NAME } from '../lib/constants';

type SiteState =
  | { readonly status: 'loading' }
  | { readonly status: 'error'; readonly message: string }
  | { readonly status: 'ready'; readonly site: SiteData };

const SiteContext = createContext<SiteState>({ status: 'loading' });

export function SiteProvider({ children }: { children: ReactNode }): ReactNode {
  const [state, setState] = useState<SiteState>({ status: 'loading' });

  useEffect(() => {
    let isActive = true;
    publicApi
      .fetchSite()
      .then((site) => {
        if (isActive) setState({ status: 'ready', site });
      })
      .catch((error: unknown) => {
        if (isActive) setState({ status: 'error', message: describeError(error) });
      });
    return () => {
      isActive = false;
    };
  }, []);

  return <SiteContext.Provider value={state}>{children}</SiteContext.Provider>;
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

// Name, tagline and place come from the tenant; before the site loads (or if it fails) they are empty and the page shows only what is generic.
export function useSiteIdentity(): SiteIdentity {
  const state = useSite();
  if (state.status !== 'ready') return { name: DEFAULT_SITE_NAME, tagline: '', cityLabel: '', regionLabel: '', placeLabel: '' };
  const { name, tagline, cityLabel, regionLabel } = state.site;
  return { name, tagline, cityLabel, regionLabel, placeLabel: [cityLabel, regionLabel].filter((part) => part !== '').join(' · ') };
}

// The company's name comes from the tenant; until the site loads (or if it fails) the page says only "Reservas".
export function useSiteName(): string {
  const state = useSite();
  return state.status === 'ready' ? state.site.name : DEFAULT_SITE_NAME;
}
