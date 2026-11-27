// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState } from 'react';

import { describeError } from '../../api/ApiError';
import { publicApi } from '../../api/publicApi';
import type { RescheduleOptions } from '../../api/types';

export type RescheduleOptionsState =
  | { readonly status: 'loading' }
  | { readonly status: 'error'; readonly message: string }
  | { readonly status: 'ready'; readonly options: RescheduleOptions };

// The rule state and the nights other guests hold, for one of the guest's own reservations.
export function useRescheduleOptions(code: string): RescheduleOptionsState {
  const [state, setState] = useState<RescheduleOptionsState>({ status: 'loading' });
  useEffect(() => {
    let isActive = true;
    publicApi.fetchRescheduleOptions(code)
      .then((options) => { if (isActive) setState({ status: 'ready', options }); })
      .catch((error: unknown) => { if (isActive) setState({ status: 'error', message: describeError(error) }); });
    return () => { isActive = false; };
  }, [code]);
  return state;
}
