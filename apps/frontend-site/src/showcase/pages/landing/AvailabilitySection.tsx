// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type FormEvent, type ReactNode } from 'react';

import { useBooking } from '../../BookingContext';
import { DateRangePicker } from '../../components/DateRangePicker';
import { GuestsField, type Guests } from '../../components/GuestsField';
import { Icon } from '../../components/Icon';
import type { DateRange } from '../../hooks/dateRange.types';
import { defaultStay, toIso } from '../../stayDates';
import { useShowcase } from '../../ShowcaseContext';
import type { Offer } from '../../offer.types';
import { AvailabilityResults } from './AvailabilityResults';

function uniqueRules(offers: readonly Offer[]): readonly string[] {
  return [...new Set(offers.flatMap((offer) => offer.rules.map((rule) => rule.label)))];
}

// "Ver disponibilidade" of the prototype, reworded: Pacote A has no live availability, so "Ver opções" opens the
// pre-reservation with the chosen dates and guests, and the team confirms from the panel.
export function AvailabilitySection(): ReactNode {
  const { openBooking } = useBooking();
  const showcase = useShowcase();
  const [range, setRange] = useState<DateRange>(() => defaultStay());
  const [guests, setGuests] = useState<Guests>({ adults: 2, children: 0 });

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    openBooking({
      kind: 'lodging', guests: guests.adults + guests.children,
      ...(range.checkIn === undefined ? {} : { checkIn: toIso(range.checkIn) }),
      ...(range.checkOut === undefined ? {} : { checkOut: toIso(range.checkOut) }),
    });
  }

  const terms = showcase.status === 'ready' ? uniqueRules(showcase.offers.lodging) : [];

  return (
    <section className="availability" id="disponibilidade" aria-labelledby="availability-title">
      <h2 id="availability-title"><Icon name="calendar" />Escolha as datas e peça sua pré-reserva</h2>
      <form className="availability-form" noValidate onSubmit={handleSubmit}>
        <DateRangePicker id="datesField" label="Datas" range={range} onChange={setRange} />
        <GuestsField label="Hóspedes" guests={guests} onChange={setGuests} />
        <button type="submit" className="btn btn-primary submit-button"><Icon name="search" />Ver opções</button>
      </form>
      <p className="booking-hint">Reserve aqui em poucos passos — ou fale com a gente no WhatsApp.</p>
      {showcase.status === 'ready' && <AvailabilityResults offers={showcase.offers.lodging} range={range} adults={guests.adults} childCount={guests.children} />}
      <p className="booking-hint">Pré-reserva sem pagamento: a equipe confirma a disponibilidade e o valor, e você acompanha o status na Área do hóspede.</p>
      {terms.length > 0 && (
        <section className="results-terms" aria-labelledby="terms-title">
          <h3 id="terms-title"><Icon name="shield" />Condições</h3>
          <ul>
            {terms.map((term) => <li key={term}><Icon name="shield" />{term}</li>)}
          </ul>
        </section>
      )}
    </section>
  );
}
