// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState } from 'react';

import { publicApi } from '../../api/publicApi';
import type { SecurityDepositTerm } from '../../api/types';

export type SecurityDepositTermState = { readonly status: 'idle' | 'loading' | 'failed' } | { readonly status: 'ready'; readonly term: SecurityDepositTerm | null };

// The term in force, read only while the stay needs it (inside the cancellation deadline); a failure lets the guest try again.
export function useSecurityDepositTerm(isNeeded: boolean): { readonly state: SecurityDepositTermState; readonly reload: () => void } {
  const [state, setState] = useState<SecurityDepositTermState>({ status: 'idle' });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!isNeeded) return undefined;
    let isActive = true;
    setState({ status: 'loading' });
    publicApi.fetchSecurityDepositTerm()
      .then((term) => { if (isActive) setState({ status: 'ready', term }); })
      .catch(() => { if (isActive) setState({ status: 'failed' }); });
    return () => { isActive = false; };
  }, [isNeeded, attempt]);
  return { state, reload: () => setAttempt((count) => count + 1) };
}
