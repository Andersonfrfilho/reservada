// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type FormEvent, type ReactNode } from 'react';

import { useBooking } from '../../BookingContext';
import { DatesField } from '../../components/DatesField';
import { GuestsField, type Guests } from '../../components/GuestsField';
import { Icon } from '../../components/Icon';
import type { DateRange } from '../../hooks/useDateRange';
import { defaultStay, toIso } from '../../stayDates';
import { useShowcase } from '../../ShowcaseContext';
import { AvailabilityResults } from './AvailabilityResults';

const TERMS = [
  { icon: 'shield', label: 'Sinal de 30% por Pix' },
  { icon: 'moon', label: 'Chalés: sex e sáb +20%' },
  { icon: 'coffee', label: 'Chalés: café colonial incluso' },
  { icon: 'home', label: 'Casa da Roça: pacote sex 10h → dom 18h' },
] as const;

// "Ver disponibilidade" of docs/preview/landing.html, reworded: Pacote A has no live availability, so "Ver opções" opens the
// pre-reservation with the chosen dates and guests, and the team confirms by WhatsApp.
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

  return (
    <section className="availability" id="disponibilidade" aria-labelledby="availability-title">
      <h2 id="availability-title"><Icon name="calendar" />Escolha as datas e peça sua pré-reserva</h2>
      <form className="availability-form" noValidate onSubmit={handleSubmit}>
        <DatesField label="Datas" range={range} onChange={setRange} />
        <GuestsField label="Hóspedes" guests={guests} onChange={setGuests} />
        <button type="submit" className="btn btn-primary submit-button"><Icon name="search" />Ver opções</button>
      </form>
      <p className="booking-hint">Reserve aqui em poucos passos — ou fale com a gente no WhatsApp.</p>
      {showcase.status === 'ready' && <AvailabilityResults offers={showcase.offers.lodging} range={range} adults={guests.adults} childCount={guests.children} />}
      <p className="booking-hint">Pré-reserva sem pagamento: a equipe confirma a disponibilidade e o valor pelo WhatsApp.</p>
      <section className="results-terms" aria-labelledby="terms-title">
        <h3 id="terms-title"><Icon name="shield" />Condições</h3>
        <ul>
          {TERMS.map((term) => <li key={term.label}><Icon name={term.icon} />{term.label}</li>)}
        </ul>
      </section>
    </section>
  );
}
