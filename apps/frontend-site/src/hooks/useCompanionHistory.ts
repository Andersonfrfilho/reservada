// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState } from 'react';

import { publicApi } from '../api/publicApi';
import { useGuest } from '../context/GuestContext';
import type { CompanionHistoryEntry } from '../../../api/src/shared/booking/companionHistory';

// People from the logged guest's earlier reservations; a visitor without a session (or a failed read) simply has none.
export function useCompanionHistory(): readonly CompanionHistoryEntry[] {
  const { guest } = useGuest();
  const guestId = guest?.id;
  const [history, setHistory] = useState<readonly CompanionHistoryEntry[]>([]);

  useEffect(() => {
    if (guestId === undefined) return undefined;
    let isActive = true;
    publicApi.fetchCompanionHistory()
      .then((entries) => { if (isActive) setHistory(entries); })
      .catch(() => { if (isActive) setHistory([]); });
    return () => { isActive = false; };
  }, [guestId]);

  return guestId === undefined ? [] : history;
}
