// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState } from 'react';

import { publicApi } from '../../api/publicApi';
import type { StayQuoteBody, StayQuoteView } from '../../api/types';

const DEBOUNCE_MILLISECONDS = 250;

// The server's price for the request, or undefined while it is incomplete, loading or refused (the form shows the refusal itself).
export function useStayQuote(body: StayQuoteBody | undefined): StayQuoteView | undefined {
  const [quote, setQuote] = useState<StayQuoteView | undefined>(undefined);
  const key = body === undefined ? '' : JSON.stringify(body);
  useEffect(() => {
    if (key === '') { setQuote(undefined); return undefined; }
    let isActive = true;
    const timer = setTimeout(() => {
      publicApi.fetchStayQuote(JSON.parse(key) as StayQuoteBody).then((loaded) => { if (isActive) setQuote(loaded); }).catch(() => { if (isActive) setQuote(undefined); });
    }, DEBOUNCE_MILLISECONDS);
    return () => { isActive = false; clearTimeout(timer); };
  }, [key]);
  return quote;
}
