// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { listAddons } from '@/api/addonsApi';
import { fetchBirthdaySuggestions } from '@/api/reservationsApi';
import type { Companion, ReservationDetail } from '@/api/types';
import { useResource } from '@/hooks/useResource';
import { ageOn, birthdayTiming, formatBirthDate, ZODIAC_LABEL, zodiacSignOf } from '@/lib/birthday';
import { formatIsoDate } from '@/lib/format';
import { GENDER_LABEL, OCCASION_KIND, OCCASION_LABEL, type WelcomeBody } from '@/lib/welcome';
import { Chip } from '@/ui/Chip';

type WelcomeBlockProps = { reservation: Pick<ReservationDetail, 'checkIn' | 'checkOut' | 'guestName' | 'addons'>; welcome: WelcomeBody; companions: readonly Companion[] };
type Person = { name: string; birthDate: string };

function describeOccasion(welcome: WelcomeBody): string | undefined {
  if (welcome.occasionKind === null) return undefined;
  const label = OCCASION_LABEL[welcome.occasionKind];
  if (welcome.occasionKind === OCCASION_KIND.OTHER) return `${label}: ${welcome.occasionNote ?? ''}`;
  return `${label}${welcome.occasionNote ? ` (${welcome.occasionNote})` : ''}${welcome.occasionDate ? ` · ${formatIsoDate(welcome.occasionDate)}` : ''}`;
}

function BirthdayLine({ person, reservation, suggestions }: { person: Person; reservation: WelcomeBlockProps['reservation']; suggestions: Record<string, string> | undefined }): ReactNode {
  const sign = zodiacSignOf(person.birthDate);
  const timing = birthdayTiming({ birthDate: person.birthDate, checkIn: reservation.checkIn, checkOut: reservation.checkOut });
  const age = ageOn(person.birthDate, reservation.checkIn);
  return (
    <li>
      <span className="birthday-line">
        <strong>{person.name}</strong>
        <span>Aniversário {formatBirthDate(person.birthDate)}{age === undefined ? '' : ` · ${age} anos`}{sign ? ` · ${ZODIAC_LABEL[sign]}` : ''}</span>
        {timing?.kind === 'during' ? <span className="birthday-highlight">Faz aniversário durante a estadia!</span> : null}
        {timing?.kind === 'near' ? <small className="muted">Aniversário a {timing.daysFromStay} dia(s) da estadia</small> : null}
      </span>
      {sign && suggestions?.[sign] ? <p className="zodiac-suggestion muted">Sugestão para a equipe: {suggestions[sign]}</p> : null}
    </li>
  );
}

// What the welcome surprise is prepared from (staff only, detail only): never in lists, exports or the guest area. The sign and the suggestion are computed here.
export function WelcomeBlock({ reservation, welcome, companions }: WelcomeBlockProps): ReactNode {
  const suggestions = useResource(fetchBirthdaySuggestions, []);
  const addons = useResource(listAddons, []);
  const occasion = describeOccasion(welcome);
  const genders = [
    ...(welcome.bookerGender ? [`Quem reserva: ${GENDER_LABEL[welcome.bookerGender]}`] : []),
    ...companions.filter((companion) => companion.gender).map((companion) => `${companion.name}: ${GENDER_LABEL[companion.gender ?? 'other']}`),
  ];
  const people: Person[] = [
    ...(welcome.bookerBirthDate ? [{ name: reservation.guestName, birthDate: welcome.bookerBirthDate }] : []),
    ...companions.flatMap((companion) => (companion.birthDate ? [{ name: companion.name, birthDate: companion.birthDate }] : [])),
  ];
  const chosen = new Set(reservation.addons.map((addon) => addon.productId));
  const hasBirthdayDuringStay = people.some((person) => birthdayTiming({ birthDate: person.birthDate, checkIn: reservation.checkIn, checkOut: reservation.checkOut })?.kind === 'during');
  const birthdayAddons = hasBirthdayDuringStay || welcome.occasionKind === OCCASION_KIND.BIRTHDAY
    ? (addons.data ?? []).filter((addon) => addon.rules.occasionKinds.includes(OCCASION_KIND.BIRTHDAY) && !chosen.has(addon.id)) : [];
  return (
    <section className="detail-section">
      <div className="section-head"><h3>Surpresa de boas-vindas</h3><Chip tone="green">Surpresa</Chip></div>
      <dl className="detail-grid">
        {occasion ? <div><dt>Ocasião</dt><dd>{occasion}</dd></div> : null}
        {welcome.lovesNote ? <div><dt>Ama</dt><dd>{welcome.lovesNote}</dd></div> : null}
        {genders.length > 0 ? <div className="is-wide"><dt>Gênero (opcional, só para a surpresa)</dt><dd>{genders.join(' · ')}</dd></div> : null}
        {people.length > 0 ? (
          <div className="is-wide"><dt>Aniversários (só a equipe vê)</dt><dd><ul className="detail-list">{people.map((person) => <BirthdayLine key={`${person.name}-${person.birthDate}`} person={person} reservation={reservation} suggestions={suggestions.data?.suggestions} />)}</ul></dd></div>
        ) : null}
        {birthdayAddons.length > 0 ? <div className="is-wide"><dt>Opcionais de aniversário</dt><dd>Sugestão para a equipe: {birthdayAddons.map((addon) => addon.name).join(', ')}</dd></div> : null}
      </dl>
    </section>
  );
}
