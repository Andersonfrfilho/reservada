// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { describeError } from '../api/ApiError';
import { publicApi } from '../api/publicApi';
import type { ShowcaseAddon, ShowcaseData } from '../api/types';
import { useSitePhotos, useSitePresentation } from '../context/SiteContext';
import { useSitePhotoDetails } from '../context/sitePhotoDetails';
import { readSiteBootstrap } from '../lib/siteBootstrap';
import { buildOffers, type ShowcaseOffers } from './buildOffers';

type ShowcaseState =
  | { readonly status: 'loading' }
  | { readonly status: 'error'; readonly message: string }
  | { readonly status: 'ready'; readonly offers: ShowcaseOffers; readonly addons: readonly ShowcaseAddon[] };

type LoadState =
  | { readonly status: 'loading' }
  | { readonly status: 'error'; readonly message: string }
  | { readonly status: 'ready'; readonly data: ShowcaseData };

const ShowcaseContext = createContext<ShowcaseState>({ status: 'loading' });

function initialLoadState(): LoadState {
  const showcase = readSiteBootstrap()?.showcase;
  return showcase ? { status: 'ready', data: showcase } : { status: 'loading' };
}

export function ShowcaseProvider({ children }: { children: ReactNode }): ReactNode {
  const [loaded, setLoaded] = useState<LoadState>(initialLoadState);
  const { restaurant } = useSitePresentation();
  const { gallery: sitePhotos, restaurant: restaurantPhotos, common: commonPhotos } = useSitePhotos();
  const { common: commonDetails = [] } = useSitePhotoDetails();
  const commonAlts = useMemo(() => commonDetails.map((detail) => detail.altText), [commonDetails]);
  const commonIds = useMemo(() => commonDetails.map((detail) => detail.id ?? ''), [commonDetails]);

  useEffect(() => {
    let isActive = true;
    publicApi
      .fetchShowcase()
      .then((data) => {
        if (isActive) setLoaded((current) => (current.status === 'ready' && JSON.stringify(current.data) === JSON.stringify(data) ? current : { status: 'ready', data }));
      })
      .catch((error: unknown) => {
        // Data the page opened with stays on screen when the refresh fails.
        if (isActive) setLoaded((current) => (current.status === 'ready' ? current : { status: 'error', message: describeError(error) }));
      });
    return () => {
      isActive = false;
    };
  }, []);

  const state = useMemo<ShowcaseState>(
    () => (loaded.status === 'ready' ? { status: 'ready', offers: buildOffers({ data: loaded.data, restaurant, sitePhotos, restaurantPhotos, commonPhotos, commonAlts, commonIds }), addons: loaded.data.addons ?? [] } : loaded),
    [loaded, restaurant, sitePhotos, restaurantPhotos, commonPhotos, commonAlts, commonIds],
  );

  return <ShowcaseContext.Provider value={state}>{children}</ShowcaseContext.Provider>;
}

export function useShowcase(): ShowcaseState {
  return useContext(ShowcaseContext);
}

const NO_ADDONS: readonly ShowcaseAddon[] = [];

// The company's optional extras; empty while loading or when it has none.
export function useAddons(): readonly ShowcaseAddon[] {
  const state = useContext(ShowcaseContext);
  return state.status === 'ready' ? state.addons : NO_ADDONS;
}
