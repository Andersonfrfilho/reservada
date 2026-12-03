// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState } from 'react';

import { publicApi } from '../../api/publicApi';
import type { StayQuoteBody, StayQuoteView } from '../../api/types';

const DEBOUNCE_MILLISECONDS = 250;

type QuoteState = { readonly key: string; readonly quote: StayQuoteView | undefined };

// A quote answers one request only: once the form moves on to another, the old answer is gone until the new one arrives.
export function quoteForKey(state: QuoteState, key: string): StayQuoteView | undefined {
  return state.key === key ? state.quote : undefined;
}

// The server's price for the request, or undefined while it is incomplete, loading or refused (the form shows the refusal itself).
export function useStayQuote(body: StayQuoteBody | undefined): StayQuoteView | undefined {
  const [state, setState] = useState<QuoteState>({ key: '', quote: undefined });
  const key = body === undefined ? '' : JSON.stringify(body);
  useEffect(() => {
    if (key === '') { setState({ key, quote: undefined }); return undefined; }
    let isActive = true;
    const timer = setTimeout(() => {
      publicApi.fetchStayQuote(JSON.parse(key) as StayQuoteBody).then((loaded) => { if (isActive) setState({ key, quote: loaded }); }).catch(() => { if (isActive) setState({ key, quote: undefined }); });
    }, DEBOUNCE_MILLISECONDS);
    return () => { isActive = false; clearTimeout(timer); };
  }, [key]);
  return quoteForKey(state, key);
}
