// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useCallback, useMemo, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from 'react';

import { describeError } from '../../api/ApiError';
import { publicApi } from '../../api/publicApi';
import type { GuestReservation, SiteBookingResult } from '../../api/types';
import { useAnimatedClose } from '../../hooks/useAnimatedClose';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { useFormDraft } from '../../hooks/useFormDraft';
import { MAXIMUM_TABLE_PEOPLE } from '../../lib/tableBookingValidation';
import { describeOpenIntervals, isClosedOn, listTimeSlots } from '../../lib/tableHours';
import { useBusinessHours } from '../hooks/useBusinessHours';
import { useDishMenu } from '../hooks/useDishMenu';
import { useScrollLock } from '../hooks/useScrollLock';
import { addDays, diffInDays, formatDayMonth, formatFullDate, parseIso, today, toIso } from '../stayDates';
import { t } from '../../i18n/messages';
import { chosenMinimumAge, DishPicker, sumDraft, toOrderLines, type DishDraft } from './DishPicker';
import { BirthDateInput } from './BirthDateInput';
import { DraftRestoredNote } from './DraftRestoredNote';
import { beginConversion } from '../../lib/marketingContext';
import { trackOrderSent } from '../../lib/tracking';
import { Icon } from './Icon';
import { PortalField } from './PortalField';
import { SelectMenu } from './SelectMenu';
import { Price } from './Price';

const MAXIMUM_LISTED_DAYS = 31;

type StayOrderDialogProps = { readonly stay: GuestReservation; readonly onClose: () => void };

function listStayDays(start: Date | undefined, end: Date | undefined): readonly Date[] {
  if (start === undefined || end === undefined) return [];
  const count = Math.min(diffInDays(start, end) + 1, MAXIMUM_LISTED_DAYS);
  return Array.from({ length: Math.max(count, 1) }, (_, index) => addDays(start, index));
}

// Advance order of a guest with a lodging reservation: a day of the stay, a time inside the restaurant hours, dishes.
export function StayOrderDialog({ stay, onClose: onCloseNow }: StayOrderDialogProps): ReactNode {
  const { close: onClose, isClosing } = useAnimatedClose(onCloseNow);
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
  const formDraft = useFormDraft({
    key: `stay-order:${stay.code}`,
    state: { isoDate, time, people, notes, dishes: draft, birthDate },
    onRestore: (stored) => {
      setDate(parseIso(stored.isoDate));
      setTime(stored.time);
      setPeople(stored.people);
      setNotes(stored.notes);
      setDraft(stored.dishes);
      setBirthDate(stored.birthDate);
    },
    onDiscard: () => { setDate(stayDays.length === 1 ? stayDays[0] : undefined); setTime(''); setPeople(2); setNotes(''); setDraft({}); setBirthDate(''); },
  });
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
    if (isoDate === '' || time === '') return setError(t('reservation.reschedule.chooseDayAndTime'));
    if (items.length === 0) return setError(t('reservation.stayOrder.chooseDish'));
    setIsSubmitting(true);
    setError(undefined);
    try {
      const marketing = await beginConversion();
      const placed = await publicApi.submitStayOrder({ ...marketing.body, reservationCode: stay.code, date: isoDate, time, people, notes: notes.trim(), items, ...(minimumAge !== undefined && birthDate !== '' ? { birthDate } : {}) });
      trackOrderSent(marketing.eventId);
      setResult(placed);
      formDraft.clear();
    } catch (failure: unknown) {
      setError(describeError(failure));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className={`checkout-scrim${isClosing ? ' is-closing' : ''}`} onClick={handleScrimClick}>
      <div className="checkout portal-dialog order-dialog" role="dialog" aria-modal="true" aria-labelledby="portalDialogTitle" ref={dialogRef} tabIndex={-1}>
        <header className="checkout-head">
          <h2 id="portalDialogTitle">{t('reservation.stayOrder.title')}</h2>
          <button type="button" className="icon-button" aria-label={t('reservation.common.close')} onClick={onClose}><Icon name="x" /></button>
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
                <h3 tabIndex={-1}>{t('reservation.stayOrder.sent')}</h3>
                <p className="success-code"><Icon name="receipt" /><span>{t('reservation.stayOrder.order')} <strong>{result.orderCode}</strong></span></p>
                <p className="portal-note"><Icon name="utensils" /><span>{[date === undefined ? '' : t('reservation.stayOrder.when', { date: formatFullDate(date), time }), t('reservation.stayOrder.linked', { code: stay.code })].filter((part) => part !== '').join(' ')}</span></p>
                <div className="checkout-actions"><button type="button" className="btn btn-primary" onClick={onClose}><Icon name="check" /><span>{t('reservation.common.done')}</span></button></div>
              </div>
            ) : (
              <>
                <DraftRestoredNote draft={formDraft} />
                <p className="portal-note"><Icon name="utensils" /><span>{t('reservation.stayOrder.intro', { code: stay.code })}</span></p>
                <div className="guest-form order-fields">
                  <div className="form-field order-day">
                    <span className="field-label" id="orderDayLabel"><Icon name="calendar" />{t('table.tableStep.day')}</span>
                    <div className="day-chips" role="group" aria-labelledby="orderDayLabel">
                      {stayDays.map((day) => (
                        <button key={toIso(day)} type="button" className="filter-pill" aria-pressed={date !== undefined && toIso(date) === toIso(day)} disabled={isDayUnavailable(day)} onClick={() => handleDateChange(day)}>{formatDayMonth(day)}</button>
                      ))}
                    </div>
                    {date !== undefined && <small className="field-hint"><Icon name="clock" />{t('table.tableStep.openingHours', { hours: describeOpenIntervals({ hours, date }) })}</small>}
                  </div>
                  <PortalField id="orderTime" label={t('table.tableStep.time')} icon="clock" error={undefined}>
                    <SelectMenu id="orderTime" label={t('table.tableStep.time')} value={time} options={[{ id: '', label: t(date === undefined ? 'reservation.reschedule.chooseDayFirst' : 'reservation.stayOrder.chooseTime') }, ...slots.map((slot) => ({ id: slot, label: slot }))]} onChange={(next) => { setTime(next); setDraft({}); }} />
                  </PortalField>
                  <div className="form-field">
                    <span className="field-label" id="orderPeopleLabel"><Icon name="users" />{t('table.review.people')}</span>
                    <div className="people-stepper stepper" role="group" aria-labelledby="orderPeopleLabel">
                      <button type="button" className="icon-button" aria-label={t('reservation.stayOrder.fewerPeople')} disabled={people <= 1} onClick={() => setPeople(people - 1)}><Icon name="minus" /></button>
                      <output className="stepper-count" aria-live="polite">{people}</output>
                      <button type="button" className="icon-button" aria-label={t('reservation.stayOrder.morePeople')} disabled={people >= MAXIMUM_TABLE_PEOPLE} onClick={() => setPeople(people + 1)}><Icon name="plus" /></button>
                    </div>
                  </div>
                  <div className="form-field order-dishes"><span className="field-label"><Icon name="utensils" />{t('table.review.dishes')}</span><DishPicker state={menu} draft={draft} onChange={setDraft} isGrid /></div>
                  {minimumAge !== undefined && (
                    <PortalField id="orderBirthDate" label={t('offers.welcome.birthDate')} icon="calendar" error={undefined}>
                      <BirthDateInput id="orderBirthDate" value={birthDate} nextId="orderNotes" onChange={setBirthDate} />
                      <small className="field-hint">{t('reservation.stayOrder.minimumAge', { age: minimumAge })}</small>
                    </PortalField>
                  )}
                  <div className="order-notes">
                    <PortalField id="orderNotes" label={t('reservation.common.message')} icon="message" hint={t('reservation.common.optional')} error={undefined}>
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
              <p className="order-total"><Icon name="receipt" /><span>{t('reservation.stayOrder.total')} <strong><Price cents={total} /></strong><small>{t('table.footer.paidOnSite')}</small></span></p>
              <button type="submit" className="btn btn-primary" aria-busy={isSubmitting} disabled={isSubmitting}><Icon name="check" /><span>{t(isSubmitting ? 'reservation.common.sending' : 'reservation.common.sendRequest')}</span></button>
            </div>
          </footer>
        )}
        </form>
      </div>
    </div>
  );
}
