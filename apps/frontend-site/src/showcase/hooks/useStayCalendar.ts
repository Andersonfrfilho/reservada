// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState } from 'react';

import { EMPTY_STAY_CALENDAR, type StayCalendar } from '../../../../api/src/shared/booking/stayRules.types';
import { publicApi } from '../../api/publicApi';

// One load per visit, shared by every calendar on the page; a failed load leaves the package rules alone (the server still refuses).
let pending: Promise<StayCalendar> | undefined;

function loadOnce(): Promise<StayCalendar> {
  pending ??= publicApi.fetchStayCalendar().catch(() => {
    pending = undefined;
    return EMPTY_STAY_CALENDAR;
  });
  return pending;
}

export function useStayCalendar(): StayCalendar {
  const [calendar, setCalendar] = useState<StayCalendar>(EMPTY_STAY_CALENDAR);
  useEffect(() => {
    let isActive = true;
    void loadOnce().then((loaded) => { if (isActive) setCalendar(loaded); });
    return () => { isActive = false; };
  }, []);
  return calendar;
}
