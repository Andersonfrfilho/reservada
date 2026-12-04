// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';

import { t } from '../../../i18n/messages';
import { useSitePresentation } from '../../../context/SiteContext';
import { useBooking } from '../../BookingContext';
import { DateRangePicker } from '../../components/DateRangePicker';
import { GuestsField, type Guests } from '../../components/GuestsField';
import { Icon } from '../../components/Icon';
import { LinkedText } from '../../components/LinkedText';
import type { DateRange } from '../../hooks/dateRange.types';
import { useBookedDays } from '../../hooks/useBookedDays';
import { useStayCalendar } from '../../hooks/useStayCalendar';
import { useOccupiedPackageIds } from '../../hooks/useOccupiedPackageIds';
import { buildStartRule } from '../../packageCalendar';
import { defaultStay, parseIso, toIso } from '../../stayDates';
import { useShowcase } from '../../ShowcaseContext';
import { SeasonHighlights } from '../../components/SeasonHighlights';
import { sharedConditions } from '../../sharedConditions';
import { AvailabilityResults } from './AvailabilityResults';

// "Ver disponibilidade" of the prototype, reworded: Pacote A has no live availability, so "Ver opções" opens the
// pre-reservation with the chosen dates and guests, and the team confirms from the panel.
export function AvailabilitySection(): ReactNode {
  const { openBooking } = useBooking();
  const showcase = useShowcase();
  const [searchParams] = useSearchParams();
  // "Ver datas e reservar" of a detail page arrives as ?unidade=<id>[&entrada=&saida=]: that unit's days are the ones struck through.
  const preferredId = searchParams.get('unidade') ?? undefined;
  const [isDefaultRange, setIsDefaultRange] = useState(() => parseIso(searchParams.get('entrada') ?? '') === undefined || parseIso(searchParams.get('saida') ?? '') === undefined);
  const [range, setRangeState] = useState<DateRange>(() => {
    const checkIn = parseIso(searchParams.get('entrada') ?? '');
    const checkOut = parseIso(searchParams.get('saida') ?? '');
    return checkIn !== undefined && checkOut !== undefined ? { checkIn, checkOut } : defaultStay();
  });
  // A range the visitor picked is never moved; only the opening one follows the calendar once it loads.
  function setRange(next: DateRange): void {
    setIsDefaultRange(false);
    setRangeState(next);
  }
  const [openSignal, setOpenSignal] = useState(0);
  const blockedDays = useBookedDays(preferredId);
  const preferred = showcase.status === 'ready' ? showcase.offers.lodging.find((offer) => offer.id === preferredId) : undefined;
  const stayCalendar = useStayCalendar();
  useEffect(() => {
    if (!isDefaultRange) return;
    const opening = defaultStay(stayCalendar);
    setRangeState((current) => (current.checkIn?.getTime() === opening.checkIn?.getTime() ? current : { checkIn: opening.checkIn, checkOut: opening.checkOut }));
  }, [isDefaultRange, stayCalendar]);
  const startRule = buildStartRule({ offer: preferred, blocked: blockedDays, calendar: stayCalendar });
  const occupiedIds = useOccupiedPackageIds(range);
  useEffect(() => {
    if (preferredId === undefined) return undefined;
    const timer = window.setTimeout(() => setOpenSignal((current) => current + 1), 500);
    return () => window.clearTimeout(timer);
  }, [preferredId]);
  const [guests, setGuests] = useState<Guests>({ adults: 2, children: 0 });

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    openBooking({
      kind: 'lodging', guests: guests.adults + guests.children, adults: guests.adults, children: guests.children,
      ...(range.checkIn === undefined ? {} : { checkIn: toIso(range.checkIn) }),
      ...(range.checkOut === undefined ? {} : { checkOut: toIso(range.checkOut) }),
    });
  }

  const notice = useSitePresentation().stay.notice ?? '';
  const terms = showcase.status === 'ready' ? sharedConditions(showcase.offers.lodging) : [];

  return (
    <section className="availability" id="disponibilidade" aria-labelledby="availability-title">
      <h2 id="availability-title"><Icon name="calendar" />{t('landing.availability.title')}</h2>
      {notice !== '' && <p className="availability-notice" data-preview-field="stay"><Icon name="sun" /><span>{notice}</span></p>}
      <SeasonHighlights />
      <form className="availability-form" noValidate onSubmit={handleSubmit}>
        <DateRangePicker id="datesField" label={t('landing.availability.dates')} range={range} onChange={setRange} blockedDays={blockedDays} openSignal={openSignal} startRule={startRule} />
        <GuestsField label={t('landing.availability.guests')} guests={guests} onChange={setGuests} />
        <button type="submit" className="btn btn-primary submit-button"><Icon name="search" />{t('landing.availability.viewOptions')}</button>
      </form>
      <p className="booking-hint">{t('landing.availability.hintSteps')}</p>
      {showcase.status === 'ready' && <AvailabilityResults offers={showcase.offers.lodging} range={range} adults={guests.adults} childCount={guests.children} occupiedIds={occupiedIds} {...(preferredId === undefined ? {} : { preferredId })} />}
      <p className="booking-hint">{t('landing.availability.hintNoPayment')}</p>
      {terms.length > 0 && (
        <section className="results-terms" aria-labelledby="terms-title">
          <h3 id="terms-title"><Icon name="shield" />{t('landing.availability.terms')}</h3>
          <ul>
            {terms.map((term) => <li key={term}><Icon name="shield" /><span><LinkedText text={term} /></span></li>)}
          </ul>
        </section>
      )}
    </section>
  );
}
