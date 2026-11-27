// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useCallback, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from 'react';

import { describeError } from '../../api/ApiError';
import { publicApi } from '../../api/publicApi';
import type { GuestReservation, RescheduleResult } from '../../api/types';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { describeDeadline, describeUsage } from '../../lib/rescheduleRules';
import { useRescheduleOptions } from '../hooks/useRescheduleOptions';
import type { DateRange } from '../hooks/dateRange.types';
import { useScrollLock } from '../hooks/useScrollLock';
import { useShowcase } from '../ShowcaseContext';
import { toIso } from '../stayDates';
import { Icon } from './Icon';
import { RescheduleStayFields } from './RescheduleStayFields';
import { RescheduleTableFields } from './RescheduleTableFields';

type RescheduleDialogProps = { readonly stay: GuestReservation; readonly onClose: () => void; readonly onChanged: () => void };

// The guest moves the dates (or the table day and time) of their own reservation; the server checks the rule and that the new dates are free.
export function RescheduleDialog({ stay, onClose, onChanged }: RescheduleDialogProps): ReactNode {
  const dialogRef = useRef<HTMLDivElement>(null);
  const showcase = useShowcase();
  const loaded = useRescheduleOptions(stay.code);
  const isTable = stay.kind === 'restaurant';
  const [range, setRange] = useState<DateRange>({ checkIn: undefined, checkOut: undefined });
  const [time, setTime] = useState('');
  const [error, setError] = useState<string | undefined>(undefined);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [result, setResult] = useState<RescheduleResult | undefined>(undefined);
  const handleEscape = useCallback(() => onClose(), [onClose]);
  useFocusTrap(dialogRef, handleEscape);
  useScrollLock(true);
  const offer = showcase.status === 'ready' ? showcase.offers.all.find((candidate) => candidate.title === stay.packageName) : undefined;
  const isComplete = isTable ? range.checkIn !== undefined && time !== '' : range.checkIn !== undefined && range.checkOut !== undefined;

  function handleScrimClick(event: MouseEvent<HTMLDivElement>): void {
    if (event.target === event.currentTarget) onClose();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (range.checkIn === undefined || !isComplete) return setError(isTable ? 'Escolha o dia e o horário.' : 'Escolha a entrada e a saída.');
    setIsSubmitting(true);
    setError(undefined);
    try {
      setResult(await publicApi.submitReschedule(stay.code, { checkIn: toIso(range.checkIn), checkOut: isTable || range.checkOut === undefined ? null : toIso(range.checkOut), time: isTable ? time : null }));
      onChanged();
    } catch (failure: unknown) {
      setError(describeError(failure));
    } finally {
      setIsSubmitting(false);
    }
  }

  const state = loaded.status === 'ready' ? loaded.options.state : undefined;
  return (
    <div className="checkout-scrim" onClick={handleScrimClick}>
      <div className="checkout portal-dialog reschedule-dialog" role="dialog" aria-modal="true" aria-labelledby="portalDialogTitle" ref={dialogRef} tabIndex={-1}>
        <header className="checkout-head">
          <h2 id="portalDialogTitle">Trocar a data</h2>
          <button type="button" className="icon-button" aria-label="Fechar" onClick={onClose}><Icon name="x" /></button>
        </header>
        <div className="checkout-body"><div className="checkout-stage">
          {loaded.status === 'loading' && <p className="showcase-state" role="status">Carregando…</p>}
          {loaded.status === 'error' && <p className="portal-note" role="alert"><Icon name="x-circle" /><span>{loaded.message}</span></p>}
          {result !== undefined && (
            <div className="success-panel" role="status">
              <svg className="success-check" viewBox="0 0 52 52" aria-hidden="true"><circle className="success-circle" cx="26" cy="26" r="24" fill="none" /><path className="success-tick" d="M14 27l8 8 16-17" fill="none" /></svg>
              <h3 tabIndex={-1}>Data trocada</h3>
              <p className="portal-note"><Icon name="check-circle" /><span>Reserva {stay.code} com a nova data. A equipe foi avisada e o status continua o mesmo. {describeUsage(result.state)}.</span></p>
              <div className="checkout-actions"><button type="button" className="btn btn-primary" onClick={onClose}><Icon name="check" /><span>Concluir</span></button></div>
            </div>
          )}
          {result === undefined && state !== undefined && loaded.status === 'ready' && (
            <form className="guest-form" noValidate onSubmit={(event) => void handleSubmit(event)}>
              <p className="portal-note"><Icon name="clock" /><span>Troca {describeDeadline(state)} · <strong>{describeUsage(state)}</strong>. Só para datas livres, com as mesmas pessoas.</span></p>
              {isTable
                ? <RescheduleTableFields current={{ checkIn: stay.checkIn, time: stay.reservedTime ?? '' }} date={range.checkIn} time={time} onDateChange={(date) => { setRange({ checkIn: date, checkOut: undefined }); setTime(''); }} onTimeChange={setTime} />
                : <RescheduleStayFields current={{ checkIn: stay.checkIn, checkOut: stay.checkOut ?? stay.checkIn }} offer={offer} occupiedRanges={loaded.options.occupiedRanges} range={range} onChange={setRange} />}
              {error !== undefined && <p className="portal-note" role="alert"><Icon name="x-circle" /><span>{error}</span></p>}
              <div className="checkout-actions">
                <button type="submit" className="btn btn-primary" aria-busy={isSubmitting} disabled={isSubmitting || !isComplete}><Icon name="check" /><span>{isSubmitting ? 'Trocando…' : 'Confirmar troca'}</span></button>
              </div>
            </form>
          )}
        </div></div>
      </div>
    </div>
  );
}
