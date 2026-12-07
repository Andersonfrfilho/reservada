// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState } from 'react';

import { publicApi } from '../api/publicApi';

export const PAYMENT_WATCH_INTERVAL_MS = 5000;
// The reservation left "awaiting payment": paid and being cleared, confirmed, or the hold fell.
const SETTLED_STATUSES: ReadonlySet<string> = new Set(['payment_confirming', 'confirmed', 'expired', 'cancelled', 'refused']);

export type PaymentWatch = 'waiting' | 'paid' | 'expired';

export function watchOutcomeOf(status: string): PaymentWatch {
  if (status === 'payment_confirming' || status === 'confirmed') return 'paid';
  return SETTLED_STATUSES.has(status) ? 'expired' : 'waiting';
}

// While the Pix is on screen, ask the server every few seconds (only with the tab in front) whether the money arrived; stops at the first answer that settles it.
export function usePaymentWatch(params: { readonly code: string; readonly token: string | undefined; readonly isActive: boolean }): { readonly outcome: PaymentWatch; readonly status: string | undefined } {
  const [outcome, setOutcome] = useState<PaymentWatch>('waiting');
  const [status, setStatus] = useState<string | undefined>(undefined);
  const { code, token, isActive } = params;
  useEffect(() => {
    if (!isActive || token === undefined || outcome !== 'waiting') return undefined;
    let isStopped = false;
    async function check(): Promise<void> {
      if (document.visibilityState === 'hidden') return;
      try {
        const reported = (await publicApi.fetchReservationRequestStatus({ code, token: token as string })).status;
        const answer = watchOutcomeOf(reported);
        if (!isStopped && answer !== 'waiting') { setStatus(reported); setOutcome(answer); }
      } catch {
        // A failed check is just "not yet": the next one tries again.
      }
    }
    const timer = window.setInterval(() => void check(), PAYMENT_WATCH_INTERVAL_MS);
    const onVisible = (): void => void check();
    document.addEventListener('visibilitychange', onVisible);
    return () => { isStopped = true; window.clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, [code, token, isActive, outcome]);
  return { outcome, status };
}
