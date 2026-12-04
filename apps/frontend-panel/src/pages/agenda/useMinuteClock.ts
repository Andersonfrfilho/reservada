// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState } from 'react';

const MINUTE_MILLISECONDS = 60_000;

// Current time, refreshed every minute: enough for "expira em 3 h 20 min".
export function useMinuteClock(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), MINUTE_MILLISECONDS);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}
