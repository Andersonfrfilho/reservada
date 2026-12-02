// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState } from 'react';

import { publicApi } from '../../api/publicApi';
import { BOOKED_WINDOW_DAYS, expandBookedRanges, NO_BLOCKED_DAYS, type BlockedDays } from '../bookedNights';
import { addDays, toIso, today } from '../stayDates';

// Days the event space is held by a confirmed stay or event: the union over the event packages (they share the space). A failed load leaves the picker free; the server still refuses.
export function useEventSpaceBlockedDays(packageIds: readonly string[]): BlockedDays {
  const [days, setDays] = useState<BlockedDays>(NO_BLOCKED_DAYS);
  const idsKey = packageIds.join('|');
  useEffect(() => {
    if (idsKey === '') return undefined;
    let isActive = true;
    const range = { from: toIso(today()), to: toIso(addDays(today(), BOOKED_WINDOW_DAYS)) };
    Promise.all(idsKey.split('|').map((packageId) => publicApi.fetchBookedRanges({ packageId, ...range })))
      .then((results) => { if (isActive) setDays(expandBookedRanges(results.flatMap((result) => result.ranges))); })
      .catch(() => undefined);
    return () => { isActive = false; };
  }, [idsKey]);
  return days;
}
