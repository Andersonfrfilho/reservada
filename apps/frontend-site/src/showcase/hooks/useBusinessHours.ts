// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState } from 'react';

import { publicApi } from '../../api/publicApi';
import type { PublicBusinessHours } from '../../api/types';
import { addDays, toIso, today } from '../stayDates';

const WINDOW_DAYS = 61;

// Restaurant hours resolved per day (weekly intervals + date exceptions); undefined while loading or if the call fails.
export function useBusinessHours(): PublicBusinessHours | undefined {
  const [hours, setHours] = useState<PublicBusinessHours | undefined>(undefined);
  useEffect(() => {
    let isActive = true;
    publicApi.fetchBusinessHours({ from: toIso(today()), to: toIso(addDays(today(), WINDOW_DAYS)) })
      .then((loaded) => { if (isActive) setHours(loaded); })
      .catch(() => undefined);
    return () => { isActive = false; };
  }, []);
  return hours;
}
