// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState } from 'react';

import { publicApi } from '../../api/publicApi';
import { toIso } from '../stayDates';

const NONE: ReadonlySet<string> = new Set();

// One call for every unit: which ones a confirmed reservation holds somewhere in the chosen stay.
export function useOccupiedPackageIds(range: { readonly checkIn: Date | undefined; readonly checkOut: Date | undefined }): ReadonlySet<string> {
  const from = range.checkIn === undefined ? '' : toIso(range.checkIn);
  const to = range.checkOut === undefined ? '' : toIso(range.checkOut);
  const [loaded, setLoaded] = useState<{ readonly key: string; readonly ids: ReadonlySet<string> } | undefined>(undefined);
  const key = `${from}|${to}`;
  useEffect(() => {
    if (from === '' || to === '' || from >= to) return undefined;
    let isActive = true;
    publicApi.fetchOccupiedPackageIds({ from, to })
      .then(({ packageIds }) => { if (isActive) setLoaded({ key, ids: new Set(packageIds) }); })
      .catch(() => undefined);
    return () => { isActive = false; };
  }, [from, to, key]);
  return loaded !== undefined && loaded.key === key ? loaded.ids : NONE;
}
