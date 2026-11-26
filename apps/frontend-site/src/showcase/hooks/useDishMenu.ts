// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState } from 'react';

import { describeError } from '../../api/ApiError';
import { publicApi } from '../../api/publicApi';
import type { MenuSections } from '../../api/types';

export type DishMenuState =
  | { readonly status: 'idle' }
  | { readonly status: 'loading' }
  | { readonly status: 'error'; readonly message: string }
  | { readonly status: 'ready'; readonly menu: MenuSections };

// The dishes served on that day and hour (the same rule the WhatsApp order applies); idle until both are chosen.
export function useDishMenu(params: { readonly date: string; readonly time: string }): DishMenuState {
  const { date, time } = params;
  const [state, setState] = useState<DishMenuState>({ status: 'idle' });
  useEffect(() => {
    if (date === '' || time === '') {
      setState({ status: 'idle' });
      return undefined;
    }
    let isActive = true;
    setState({ status: 'loading' });
    publicApi.fetchMenu({ date, time })
      .then((menu) => { if (isActive) setState({ status: 'ready', menu }); })
      .catch((error: unknown) => { if (isActive) setState({ status: 'error', message: describeError(error) }); });
    return () => { isActive = false; };
  }, [date, time]);
  return state;
}
