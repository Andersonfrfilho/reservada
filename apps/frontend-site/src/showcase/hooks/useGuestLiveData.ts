// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useCallback, useEffect, useRef, useState } from 'react';

import { describeError } from '../../api/ApiError';
import { publicApi } from '../../api/publicApi';
import type { GuestOrder, GuestReservation } from '../../api/types';
import { diffStatuses, type LiveChange } from '../../lib/guestLiveChanges';

// Often enough for "the team just confirmed" to show up while the guest looks at the page; slower while the tab is hidden (still enough for a browser notice), refreshed when it comes back.
const POLL_INTERVAL_MS = 30_000;
const HIDDEN_POLL_INTERVAL_MS = 120_000;

export type GuestLiveState =
  | { readonly status: 'loading' }
  | { readonly status: 'error'; readonly message: string }
  | { readonly status: 'ready'; readonly reservations: readonly GuestReservation[]; readonly orders: readonly GuestOrder[] };

// The guest area kept up to date: reservations and orders read again on a timer, and what changed status since the last read handed to `onChanges`.
export function useGuestLiveData(onChanges: (changes: readonly LiveChange[]) => void): { readonly state: GuestLiveState; readonly reload: () => Promise<void> } {
  const [state, setState] = useState<GuestLiveState>({ status: 'loading' });
  const previous = useRef<{ reservations?: readonly GuestReservation[]; orders?: readonly GuestOrder[] }>({});
  const lastLoadAt = useRef(0);
  const onChangesRef = useRef(onChanges);
  onChangesRef.current = onChanges;

  const load = useCallback(async (): Promise<void> => {
    lastLoadAt.current = Date.now();
    try {
      const [reservations, orders] = await Promise.all([publicApi.fetchGuestReservations(), publicApi.fetchGuestOrders().catch(() => previous.current.orders ?? [])]);
      const changes = [
        ...diffStatuses({ kind: 'reservation', before: previous.current.reservations, after: reservations }),
        ...diffStatuses({ kind: 'order', before: previous.current.orders, after: orders }),
      ];
      previous.current = { reservations, orders };
      setState({ status: 'ready', reservations, orders });
      if (changes.length > 0) onChangesRef.current(changes);
    } catch (error: unknown) {
      if (previous.current.reservations === undefined) setState({ status: 'error', message: describeError(error) });
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => {
      const isDue = document.visibilityState === 'visible' || Date.now() - lastLoadAt.current >= HIDDEN_POLL_INTERVAL_MS;
      if (isDue) void load();
    }, POLL_INTERVAL_MS);
    const handleVisibility = (): void => { if (document.visibilityState === 'visible') void load(); };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', handleVisibility); };
  }, [load]);

  return { state, reload: load };
}
