// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { describeError } from '../../api/ApiError';
import { publicApi } from '../../api/publicApi';
import type { GuestReservation } from '../../api/types';
import { t } from '../../i18n/messages';
import { Icon } from './Icon';

type StayPayNowProps = { readonly stay: GuestReservation; readonly onStarted: () => void };

// "Pagar" on a pre-reservation still without a charge: the server turns it into a hold with its payment, then the list reloads and shows the usual payment.
export function StayPayNow({ stay, onStarted }: StayPayNowProps): ReactNode {
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);

  const start = (): void => {
    setIsBusy(true);
    setError(undefined);
    publicApi.startReservationPayment(stay.code)
      .then(() => onStarted())
      .catch((failure: unknown) => setError(describeError(failure)))
      .finally(() => setIsBusy(false));
  };

  return (
    <div className="stay-payment">
      <button type="button" className="stay-action" disabled={isBusy} onClick={start}>
        <Icon name="receipt" /><span>{isBusy ? t('showcase.stays.payNowBusy') : t('showcase.stays.payNow')}</span>
      </button>
      {error !== undefined && <p className="stay-hint" role="alert"><Icon name="clock" />{error}</p>}
    </div>
  );
}
