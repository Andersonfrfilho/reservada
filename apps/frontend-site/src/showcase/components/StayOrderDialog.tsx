// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useCallback, useMemo, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from 'react';

import { describeError } from '../../api/ApiError';
import { publicApi } from '../../api/publicApi';
import type { GuestReservation, SiteBookingResult } from '../../api/types';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { MAXIMUM_TABLE_PEOPLE } from '../../lib/tableBookingValidation';
import { describeOpenIntervals, isClosedOn, listTimeSlots } from '../../lib/tableHours';
import { useBusinessHours } from '../hooks/useBusinessHours';
import { useDishMenu } from '../hooks/useDishMenu';
import { useScrollLock } from '../hooks/useScrollLock';
import { addDays, diffInDays, formatDayMonth, formatFullDate, parseIso, today, toIso } from '../stayDates';
import { formatBrl } from '../buildOffers';
import { chosenMinimumAge, DishPicker, sumDraft, toOrderLines, type DishDraft } from './DishPicker';
import { BirthDateInput } from './BirthDateInput';
import { Icon } from './Icon';
import { PortalField } from './PortalField';
import { SelectMenu } from './SelectMenu';

const MAXIMUM_LISTED_DAYS = 31;

type StayOrderDialogProps = { readonly stay: GuestReservation; readonly onClose: () => void };

function listStayDays(start: Date | undefined, end: Date | undefined): readonly Date[] {
  if (start === undefined || end === undefined) return [];
  const count = Math.min(diffInDays(start, end) + 1, MAXIMUM_LISTED_DAYS);
  return Array.from({ length: Math.max(count, 1) }, (_, index) => addDays(start, index));
}

// Advance order of a guest with a lodging reservation: a day of the stay, a time inside the restaurant hours, dishes.
export function StayOrderDialog({ stay, onClose }: StayOrderDialogProps): ReactNode {
  const dialogRef = useRef<HTMLDivElement>(null);
  const hours = useBusinessHours();
  const stayDays = useMemo(() => listStayDays(parseIso(stay.checkIn), parseIso(stay.checkOut ?? stay.checkIn)), [stay.checkIn, stay.checkOut]);
  const [date, setDate] = useState<Date | undefined>(() => (stayDays.length === 1 ? stayDays[0] : undefined));
  const [time, setTime] = useState('');
  const [people, setPeople] = useState(2);
  const [notes, setNotes] = useState('');
  const [draft, setDraft] = useState<DishDraft>({});
  const [error, setError] = useState<string | undefined>(undefined);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [result, setResult] = useState<SiteBookingResult | undefined>(undefined);
  const isoDate = date === undefined ? '' : toIso(date);
  const menu = useDishMenu({ date: isoDate, time });
  const slots = useMemo(() => (date === undefined ? [] : listTimeSlots({ hours, date, now: new Date() })), [hours, date]);
  const [birthDate, setBirthDate] = useState('');
  const minimumAge = menu.status === 'ready' ? chosenMinimumAge({ draft, menu: menu.menu }) : undefined;
  const total = menu.status === 'ready' ? sumDraft({ draft, menu: menu.menu }) : 0;
  const handleEscape = useCallback(() => onClose(), [onClose]);
  useFocusTrap(dialogRef, handleEscape);
  useScrollLock(true);

  function isDayUnavailable(day: Date): boolean {
    return day < today() || isClosedOn({ hours, date: day });
  }

  function handleScrimClick(event: MouseEvent<HTMLDivElement>): void {
    if (event.target === event.currentTarget) onClose();
  }

  function handleDateChange(next: Date | undefined): void {
    setDate(next);
    setTime('');
    setDraft({});
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const items = toOrderLines(draft);
    if (isoDate === '' || time === '') return setError('Escolha o dia e o horário.');
    if (items.length === 0) return setError('Escolha ao menos um prato.');
    setIsSubmitting(true);
    setError(undefined);
    try {
      setResult(await publicApi.submitStayOrder({ reservationCode: stay.code, date: isoDate, time, people, notes: notes.trim(), items, ...(minimumAge !== undefined && birthDate !== '' ? { birthDate } : {}) }));
    } catch (failure: unknown) {
      setError(describeError(failure));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="checkout-scrim" onClick={handleScrimClick}>
      <div className="checkout portal-dialog order-dialog" role="dialog" aria-modal="true" aria-labelledby="portalDialogTitle" ref={dialogRef} tabIndex={-1}>
        <header className="checkout-head">
          <h2 id="portalDialogTitle">Pedir pratos</h2>
          <button type="button" className="icon-button" aria-label="Fechar" onClick={onClose}><Icon name="x" /></button>
        </header>
        <form className="order-form" noValidate onSubmit={(event) => void handleSubmit(event)}>
        <div className="checkout-body">
          <div className="checkout-stage">
            {result !== undefined ? (
              <div className="success-panel" role="status">
                <svg className="success-check" viewBox="0 0 52 52" aria-hidden="true">
                  <circle className="success-circle" cx="26" cy="26" r="24" fill="none" />
                  <path className="success-tick" d="M14 27l8 8 16-17" fill="none" />
                </svg>
                <h3 tabIndex={-1}>Pedido enviado</h3>
                <p className="success-code"><Icon name="receipt" /><span>Pedido <strong>{result.orderCode}</strong></span></p>
                <p className="portal-note"><Icon name="utensils" /><span>{date === undefined ? '' : `${formatFullDate(date)} às ${time}. `}Ligado à sua estadia {stay.code}. Os pratos são pagos no local.</span></p>
                <div className="checkout-actions"><button type="button" className="btn btn-primary" onClick={onClose}><Icon name="check" /><span>Concluir</span></button></div>
              </div>
            ) : (
              <>
                <p className="portal-note"><Icon name="utensils" /><span>Adiante os pratos de um dia da sua estadia ({stay.code}). Você paga no restaurante.</span></p>
                <div className="guest-form order-fields">
                  <div className="form-field order-day">
                    <span className="field-label" id="orderDayLabel"><Icon name="calendar" />Dia</span>
                    <div className="day-chips" role="group" aria-labelledby="orderDayLabel">
                      {stayDays.map((day) => (
                        <button key={toIso(day)} type="button" className="filter-pill" aria-pressed={date !== undefined && toIso(date) === toIso(day)} disabled={isDayUnavailable(day)} onClick={() => handleDateChange(day)}>{formatDayMonth(day)}</button>
                      ))}
                    </div>
                    {date !== undefined && <small className="field-hint"><Icon name="clock" />Funcionamento: {describeOpenIntervals({ hours, date })}</small>}
                  </div>
                  <PortalField id="orderTime" label="Horário" icon="clock" error={undefined}>
                    <SelectMenu id="orderTime" label="Horário" value={time} options={[{ id: '', label: date === undefined ? 'Escolha o dia primeiro' : 'Escolha o horário' }, ...slots.map((slot) => ({ id: slot, label: slot }))]} onChange={(next) => { setTime(next); setDraft({}); }} />
                  </PortalField>
                  <div className="form-field">
                    <span className="field-label" id="orderPeopleLabel"><Icon name="users" />Pessoas</span>
                    <div className="people-stepper stepper" role="group" aria-labelledby="orderPeopleLabel">
                      <button type="button" className="icon-button" aria-label="Menos pessoas" disabled={people <= 1} onClick={() => setPeople(people - 1)}><Icon name="minus" /></button>
                      <output className="stepper-count" aria-live="polite">{people}</output>
                      <button type="button" className="icon-button" aria-label="Mais pessoas" disabled={people >= MAXIMUM_TABLE_PEOPLE} onClick={() => setPeople(people + 1)}><Icon name="plus" /></button>
                    </div>
                  </div>
                  <div className="form-field order-dishes"><span className="field-label"><Icon name="utensils" />Pratos</span><DishPicker state={menu} draft={draft} onChange={setDraft} isGrid /></div>
                  {minimumAge !== undefined && (
                    <PortalField id="orderBirthDate" label="Sua data de nascimento" icon="calendar" error={undefined}>
                      <BirthDateInput id="orderBirthDate" value={birthDate} nextId="orderNotes" onChange={setBirthDate} />
                      <small className="field-hint">{`Um dos pratos é só para maiores de ${minimumAge} anos: precisamos conferir a idade.`}</small>
                    </PortalField>
                  )}
                  <div className="order-notes">
                    <PortalField id="orderNotes" label="Mensagem" icon="message" hint="opcional" error={undefined}>
                      <textarea id="orderNotes" rows={2} maxLength={1000} value={notes} onChange={(event) => setNotes(event.target.value)} />
                    </PortalField>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
        {result === undefined && (
          <footer className="order-footer">
            {error !== undefined && <p className="portal-note" role="alert"><Icon name="x-circle" /><span>{error}</span></p>}
            <div className="order-footer-row">
              <p className="order-total"><Icon name="receipt" /><span>Total <strong>{formatBrl(total)}</strong><small>pago no local</small></span></p>
              <button type="submit" className="btn btn-primary" aria-busy={isSubmitting} disabled={isSubmitting}><Icon name="check" /><span>{isSubmitting ? 'Enviando…' : 'Enviar pedido'}</span></button>
            </div>
          </footer>
        )}
        </form>
      </div>
    </div>
  );
}
