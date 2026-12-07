// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { describeError } from '../../api/ApiError';
import { publicApi } from '../../api/publicApi';
import type { GuestReservation } from '../../api/types';
import { t } from '../../i18n/messages';
import { Icon } from './Icon';

type StayCancelProps = { readonly stay: GuestReservation; readonly onCancelled: () => void };

// "Cancelar reserva" for a reservation with no money on it (waiting for payment or a plain request). Two steps in place, so a stray tap never cancels; the server has the last word
// (a payment that arrived meanwhile answers 409 and its message tells the guest to talk to the team).
export function StayCancel({ stay, onCancelled }: StayCancelProps): ReactNode {
  const [isAsking, setIsAsking] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);

  const confirm = (): void => {
    setIsBusy(true);
    setError(undefined);
    publicApi.cancelUnpaidReservation(stay.code)
      .then(() => { setIsAsking(false); onCancelled(); })
      .catch((failure: unknown) => { setIsAsking(false); setError(describeError(failure)); })
      .finally(() => setIsBusy(false));
  };

  return (
    <div className="stay-payment">
      {!isAsking && (
        <button type="button" className="stay-action" onClick={() => setIsAsking(true)}>
          <Icon name="x-circle" /><span>{t('showcase.stays.cancelStay')}</span>
        </button>
      )}
      {isAsking && (
        <div role="alertdialog" aria-label={t('showcase.stays.cancelStay')}>
          <p className="stay-hint"><Icon name="clock" />{t('showcase.stays.cancelStayConfirm')}</p>
          <div className="stay-actions">
            <button type="button" className="stay-action" disabled={isBusy} onClick={confirm}><Icon name="x-circle" /><span>{isBusy ? t('showcase.stays.cancelStayBusy') : t('showcase.stays.cancelStayYes')}</span></button>
            <button type="button" className="stay-action" disabled={isBusy} onClick={() => setIsAsking(false)}><span>{t('showcase.stays.cancelStayKeep')}</span></button>
          </div>
        </div>
      )}
      {error !== undefined && <p className="stay-hint" role="alert"><Icon name="clock" />{error}</p>}
    </div>
  );
}
