// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

import { describeError } from '../api/ApiError';
import { publicApi } from '../api/publicApi';
import type { SiteData } from '../api/types';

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
