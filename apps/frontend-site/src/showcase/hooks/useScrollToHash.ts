// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

const DETAIL_PATH = '/detalhe';

// react-router does not scroll to #anchors; sections appear after the catalog loads, so this re-runs when ready.
// Without a hash, a new page (or another detail) starts at the top; filter changes on /produtos keep the scroll.
export function useScrollToHash(isContentReady: boolean): void {
  const { pathname, hash, search } = useLocation();
  const pageKey = pathname === DETAIL_PATH ? `${pathname}${search}` : pathname;
  useEffect(() => {
    if (hash === '') {
      window.scrollTo({ top: 0 });
      return;
    }
    if (!isContentReady) return;
    document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView({ block: 'start' });
  }, [pageKey, hash, isContentReady]);
}
