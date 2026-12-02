// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { BookingRules, RulesPackage } from '@/api/packageRulesApi';
import { Toggle } from '@/ui/Field';
import { TimeInput } from '@/ui/TimeInput';

import { OptionalNumberField } from './OptionalNumberField';
import { OptionalStepper } from './OptionalStepper';
import { WeekdayToggles } from './WeekdayToggles';

const MAXIMUM_LENGTH = 30;
const DEFAULT_TIMES = { lodging: ['14:00', '11:00'], event: ['13:00', '23:00'] } as const;

type BookingSectionProps = { readonly category: RulesPackage['category']; readonly rules: BookingRules; readonly onChange: (rules: BookingRules) => void };

function TimePair(params: { readonly labels: readonly [string, string]; readonly values: readonly [string, string]; readonly onChange: (values: [string, string]) => void }): ReactNode {
  const [first, second] = params.values;
  return (
    <div className="form-grid">
      <div className="field"><span className="field-label">{params.labels[0]}</span><TimeInput aria-label={params.labels[0]} value={first} onChange={(value) => params.onChange([value, second])} /></div>
      <div className="field"><span className="field-label">{params.labels[1]}</span><TimeInput aria-label={params.labels[1]} value={second} onChange={(value) => params.onChange([first, value])} /></div>
    </div>
  );
}

export function BookingSection({ category, rules, onChange }: BookingSectionProps): ReactNode {
  const isLodging = category === 'lodging';
  const start = isLodging ? rules.checkInTime : rules.eventStartTime;
  const end = isLodging ? rules.checkOutTime : rules.eventEndTime;
  const hasTimes = start !== null && end !== null;
  const [defaultStart, defaultEnd] = DEFAULT_TIMES[category];

  function setTimes(values: readonly [string, string] | null): void {
    const [first, second] = values ?? [null, null];
    onChange(isLodging ? { ...rules, checkInTime: first, checkOutTime: second } : { ...rules, eventStartTime: first, eventEndTime: second });
  }

  return (
    <section className="card rules-card" aria-labelledby="rules-booking-title">
      <h2 id="rules-booking-title">Dias e horários</h2>
      <div className="field">
        <span className="field-label">{isLodging ? 'Dias em que a entrada pode ser' : 'Dias em que o evento pode ser'}</span>
        <WeekdayToggles label="Dias de início" values={rules.startWeekdays} onChange={(startWeekdays) => onChange({ ...rules, startWeekdays })} />
        <small>Nenhum marcado: qualquer dia. Só sexta + 2 noites = fim de semana fixo.</small>
      </div>
      <OptionalStepper label={isLodging ? 'Duração fixa' : 'Dias do evento'} hint={isLodging ? 'Com duração fixa a saída é calculada sozinha.' : 'Fim de semana inteiro = 3 dias.'}
        value={isLodging ? rules.nights : rules.eventDays} maximum={MAXIMUM_LENGTH} emptyLabel="o cliente escolhe"
        unit={(value) => (isLodging ? (value === 1 ? 'noite' : 'noites') : (value === 1 ? 'dia' : 'dias'))}
        onChange={(value) => onChange(isLodging ? { ...rules, nights: value } : { ...rules, eventDays: value })} />
      <Toggle label={isLodging ? 'Informar horário de entrada e saída' : 'Informar o horário do evento'} isChecked={hasTimes}
        onChange={(isChecked) => setTimes(isChecked ? [start ?? defaultStart, end ?? defaultEnd] : null)} />
      {hasTimes ? <TimePair labels={isLodging ? ['Entrada a partir de', 'Saída até'] : ['Começa às', 'Termina às']} values={[start, end]} onChange={setTimes} /> : null}
      <div className="form-grid rules-numbers">
        <OptionalNumberField label="Mínimo de pessoas" hint="Vazio: sem mínimo" value={rules.minGuests} onChange={(minGuests) => onChange({ ...rules, minGuests })} />
        <OptionalNumberField label="Máximo de pessoas" hint="Vazio: usa o número da capacidade" value={rules.maxGuests} onChange={(maxGuests) => onChange({ ...rules, maxGuests })} />
        <OptionalNumberField label="Vagas de carro" hint="Vazio: não mostrar" value={rules.parkingSpots} onChange={(parkingSpots) => onChange({ ...rules, parkingSpots })} />
      </div>
      {rules.minGuests !== null ? (
        <Toggle label="Aceitar grupos menores que o mínimo (vale o preço do pacote)" isChecked={rules.allowsSmallerParty === true} onChange={(allowsSmallerParty) => onChange({ ...rules, allowsSmallerParty })} />
      ) : null}
    </section>
  );
}
