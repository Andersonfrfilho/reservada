// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { describeError } from '../../api/ApiError';
import { publicApi } from '../../api/publicApi';
import type { CancellationOptions, CancellationRequest, GuestReservation } from '../../api/types';
import { formatCurrencyCents } from '../../i18n/formatters';
import { t } from '../../i18n/messages';
import { formatDate } from '../../lib/format';
import { Icon } from './Icon';

type StayCancelPaidProps = { readonly stay: GuestReservation; readonly onChanged: () => void };
type Loaded = { readonly options: CancellationOptions; readonly request: CancellationRequest | null };

// "Cancelar reserva" on a reservation that has money on it. Nothing is cancelled here: the guest sees the deadline, what comes back by the company's rules and other dates at the same price,
// and asks; the team decides. The reservation stays valid until then. The signed-in account is what proves who is asking (the server answers 404 for any other reservation).
export function StayCancelPaid({ stay, onChanged }: StayCancelPaidProps): ReactNode {
  const [loaded, setLoaded] = useState<Loaded | undefined>(undefined);
  const [isOpen, setIsOpen] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [reason, setReason] = useState('');
  const [notice, setNotice] = useState<string | undefined>(undefined);
  const [error, setError] = useState<string | undefined>(undefined);

  const open = (): void => {
    setIsOpen(true);
    setError(undefined);
    publicApi.fetchCancellationOptions(stay.code).then(setLoaded).catch((failure: unknown) => setError(describeError(failure)));
  };
  const submit = (): void => {
    setIsBusy(true);
    setError(undefined);
    publicApi.requestCancellation(stay.code, reason.trim())
      .then(() => { setIsConfirming(false); setNotice(t('showcase.stays.paidSent')); return publicApi.fetchCancellationOptions(stay.code).then(setLoaded); })
      .then(onChanged)
      .catch((failure: unknown) => { setIsConfirming(false); setError(describeError(failure)); })
      .finally(() => setIsBusy(false));
  };
  const moveTo = (alternative: { readonly checkIn: string; readonly checkOut: string }): void => {
    setIsBusy(true);
    setError(undefined);
    publicApi.submitReschedule(stay.code, { checkIn: alternative.checkIn, checkOut: alternative.checkOut, time: null })
      .then(() => { setIsOpen(false); onChanged(); })
      .catch((failure: unknown) => setError(describeError(failure)))
      .finally(() => setIsBusy(false));
  };

  const options = loaded?.options;
  const request = loaded?.request ?? null;
  return (
    <div className="stay-payment">
      {!isOpen && <button type="button" className="stay-action" onClick={open}><Icon name="x-circle" /><span>{t('showcase.stays.cancelStay')}</span></button>}
      {isOpen && (
        <div role="group" aria-label={t('showcase.stays.paidTitle')}>
          <p className="stay-hint"><Icon name="clock" /><strong>{t('showcase.stays.paidTitle')}</strong></p>
          {options === undefined && error === undefined && <p className="stay-hint">{t('showcase.stays.paidLoading')}</p>}
          {options !== undefined && <CancelBody options={options} request={request} reason={reason} onReason={setReason} isBusy={isBusy} isConfirming={isConfirming} onAsk={() => setIsConfirming(true)} onKeep={() => setIsConfirming(false)} onSubmit={submit} onMove={moveTo} />}
          {notice !== undefined && <p className="stay-hint" role="status"><Icon name="clock" />{notice}</p>}
          {error !== undefined && <p className="stay-hint" role="alert"><Icon name="clock" />{error}</p>}
          <div className="stay-actions"><button type="button" className="stay-action" disabled={isBusy} onClick={() => setIsOpen(false)}><span>{t('showcase.stays.paidClose')}</span></button></div>
        </div>
      )}
    </div>
  );
}

type CancelBodyProps = {
  readonly options: CancellationOptions; readonly request: CancellationRequest | null; readonly reason: string; readonly onReason: (value: string) => void; readonly isBusy: boolean; readonly isConfirming: boolean;
  readonly onAsk: () => void; readonly onKeep: () => void; readonly onSubmit: () => void; readonly onMove: (alternative: { readonly checkIn: string; readonly checkOut: string }) => void;
};

function CancelBody({ options, request, reason, onReason, isBusy, isConfirming, onAsk, onKeep, onSubmit, onMove }: CancelBodyProps): ReactNode {
  if (request?.status === 'requested') return <p className="stay-hint" role="status"><Icon name="clock" />{t('showcase.stays.paidStatusRequested')}</p>;
  if (options.reason === 'window_closed') return <p className="stay-hint" role="alert"><Icon name="clock" />{t('showcase.stays.paidWindowClosed', { date: formatDate(options.lastDay), minDays: options.deadlineDays })}</p>;
  if (!options.canCancel) return <p className="stay-hint" role="alert"><Icon name="clock" />{t('showcase.stays.paidNotAvailable')}</p>;
  const { suggestion } = options;
  return (
    <>
      {request?.status === 'declined' && <p className="stay-hint"><Icon name="clock" />{t('showcase.stays.paidStatusDeclined', { note: request.decisionNote ?? '' })}</p>}
      <p className="stay-hint"><Icon name="clock" />{t('showcase.stays.paidDeadline', { date: formatDate(options.lastDay), minDays: options.deadlineDays })}</p>
      <p className="stay-hint"><Icon name="clock" />{suggestion.refundCents > 0
        ? t('showcase.stays.paidRefund', { amount: formatCurrencyCents(suggestion.refundCents), percent: suggestion.percent, days: options.daysBefore })
        : t('showcase.stays.paidNoRefund', { days: options.daysBefore })}</p>
      {options.block.limit > 0 && <p className="stay-hint"><Icon name="clock" />{t('showcase.stays.paidBlockWarning', { limit: options.block.limit, count: options.block.cancelledThisYear })}</p>}
      {options.alternatives.length > 0 && (
        <div>
          <p className="stay-hint">{t('showcase.stays.paidAlternativesTitle')}</p>
          <div className="stay-actions">
            {options.alternatives.map((alternative) => (
              <button key={alternative.checkIn} type="button" className="stay-action" disabled={isBusy} onClick={() => onMove(alternative)}>
                <Icon name="calendar" /><span>{isBusy ? t('showcase.stays.paidAlternativeBusy') : t('showcase.stays.paidAlternativePick', { from: formatDate(alternative.checkIn), to: formatDate(alternative.checkOut) })}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      <label className="stay-hint">{t('showcase.stays.paidReasonLabel')}
        <textarea value={reason} maxLength={300} rows={2} onChange={(event) => onReason(event.target.value)} />
      </label>
      {!isConfirming && <div className="stay-actions"><button type="button" className="stay-action" disabled={isBusy} onClick={onAsk}><Icon name="x-circle" /><span>{t('showcase.stays.paidSubmit')}</span></button></div>}
      {isConfirming && (
        <div role="alertdialog" aria-label={t('showcase.stays.paidSubmit')}>
          <p className="stay-hint"><Icon name="clock" />{t('showcase.stays.paidConfirm')}</p>
          <div className="stay-actions">
            <button type="button" className="stay-action" disabled={isBusy} onClick={onSubmit}><Icon name="x-circle" /><span>{isBusy ? t('showcase.stays.cancelStayBusy') : t('showcase.stays.cancelStayYes')}</span></button>
            <button type="button" className="stay-action" disabled={isBusy} onClick={onKeep}><span>{t('showcase.stays.cancelStayKeep')}</span></button>
          </div>
        </div>
      )}
    </>
  );
}
