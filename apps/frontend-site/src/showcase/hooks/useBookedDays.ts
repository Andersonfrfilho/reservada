// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState } from 'react';

import { publicApi } from '../../api/publicApi';
import { BOOKED_WINDOW_DAYS, expandBookedRanges, NO_BLOCKED_DAYS, type BlockedDays } from '../bookedNights';
import { addDays, toIso, today } from '../stayDates';

// Days already held by confirmed reservations of one unit; a failed load leaves the picker free (the server still refuses an overlap).
export type BookedDaysState = { readonly days: BlockedDays; readonly isLoading: boolean };

export function useBookedDays(packageId: string | undefined): BlockedDays {
  return useBookedDaysState(packageId).days;
}

// Same, plus whether the days of the chosen unit are still being read (the picker says so instead of looking free for a moment).
export function useBookedDaysState(packageId: string | undefined): BookedDaysState {
  const [loaded, setLoaded] = useState<{ readonly packageId: string; readonly days: BlockedDays } | undefined>(undefined);
  useEffect(() => {
    if (packageId === undefined || packageId === '') return undefined;
    let isActive = true;
    publicApi.fetchBookedRanges({ packageId, from: toIso(today()), to: toIso(addDays(today(), BOOKED_WINDOW_DAYS)) })
      .then(({ ranges }) => { if (isActive) setLoaded({ packageId, days: expandBookedRanges(ranges) }); })
      .catch(() => { if (isActive) setLoaded({ packageId, days: NO_BLOCKED_DAYS }); });
    return () => { isActive = false; };
  }, [packageId]);
  const isPending = packageId !== undefined && packageId !== '' && (loaded === undefined || loaded.packageId !== packageId);
  return { days: loaded !== undefined && loaded.packageId === packageId ? loaded.days : NO_BLOCKED_DAYS, isLoading: isPending };
}
