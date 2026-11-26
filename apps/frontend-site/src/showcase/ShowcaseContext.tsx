// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

import { describeError } from '../api/ApiError';
import { publicApi } from '../api/publicApi';
import { buildOffers, type ShowcaseOffers } from './buildOffers';

type ShowcaseState =
  | { readonly status: 'loading' }
  | { readonly status: 'error'; readonly message: string }
  | { readonly status: 'ready'; readonly offers: ShowcaseOffers };

const ShowcaseContext = createContext<ShowcaseState>({ status: 'loading' });

export function ShowcaseProvider({ children }: { children: ReactNode }): ReactNode {
  const [state, setState] = useState<ShowcaseState>({ status: 'loading' });

  useEffect(() => {
    let isActive = true;
    publicApi
      .fetchShowcase()
      .then((data) => {
        if (isActive) setState({ status: 'ready', offers: buildOffers(data) });
      })
      .catch((error: unknown) => {
        if (isActive) setState({ status: 'error', message: describeError(error) });
      });
    return () => {
      isActive = false;
    };
  }, []);

  return <ShowcaseContext.Provider value={state}>{children}</ShowcaseContext.Provider>;
}

export function useShowcase(): ShowcaseState {
  return useContext(ShowcaseContext);
}
