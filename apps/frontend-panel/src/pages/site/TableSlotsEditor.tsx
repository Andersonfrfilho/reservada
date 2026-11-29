// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import type { TableBookingSettings, TableSlotPeriod } from '@/api/types';
import { Field, Toggle } from '@/ui/Field';
import { Icon } from '@/ui/Icon';
import { TimeInput } from '@/ui/TimeInput';

import { WeekdayToggles } from '../catalog/packageRules/WeekdayToggles';
import './tableSlotsEditor.css';

const MAXIMUM_PERIODS = 8;
const MAXIMUM_TIMES = 48;
const ALL_WEEKDAYS = [0, 1, 2, 3, 4, 5, 6];

type TableSlotsEditorProps = { value: TableBookingSettings | undefined; error?: string | undefined; onChange: (next: TableBookingSettings) => void };
type PeriodRowProps = { period: TableSlotPeriod; index: number; onChange: (next: TableSlotPeriod) => void; onRemove: () => void };

function PeriodRow({ period, index, onChange, onRemove }: PeriodRowProps): ReactNode {
  const [draftTime, setDraftTime] = useState('12:00');
  const weekdays = period.weekdays ?? [];
  const canAddTime = !period.times.includes(draftTime) && period.times.length < MAXIMUM_TIMES;

  function handleAddTime(): void {
    if (canAddTime) onChange({ ...period, times: [...period.times, draftTime].sort() });
  }

  return (
    <div className="table-slot-period">
      <Field label="Nome do período" hint="Ex.: Almoço, Jantar">{(props) => <input {...props} maxLength={40} value={period.label} onChange={(event) => onChange({ ...period, label: event.target.value })} />}</Field>
      <div className="table-slot-times" role="group" aria-label={`Horários de ${period.label || `período ${index + 1}`}`}>
        {period.times.map((time) => (
          <span className="table-slot-time" key={time}>{time}
            <button type="button" aria-label={`Remover ${time}`} onClick={() => onChange({ ...period, times: period.times.filter((entry) => entry !== time) })}><Icon name="close" /></button>
          </span>
        ))}
        {period.times.length === 0 ? <span className="muted">Nenhum horário ainda.</span> : null}
      </div>
      <div className="table-slot-add">
        <TimeInput aria-label={`Novo horário de ${period.label || `período ${index + 1}`}`} value={draftTime} onChange={setDraftTime} />
        <button type="button" className="btn btn-secondary btn-small" disabled={!canAddTime} onClick={handleAddTime}><Icon name="plus" />Adicionar horário</button>
      </div>
      <div className="table-slot-days">
        <span className="muted">{weekdays.length === 0 ? 'Vale todos os dias.' : 'Vale só nos dias marcados.'}</span>
        <WeekdayToggles label={`Dias de ${period.label || `período ${index + 1}`}`} values={weekdays} onChange={(next) => onChange({ ...period, weekdays: next })} />
        <button type="button" className="btn btn-secondary btn-small" disabled={weekdays.length === 0 || weekdays.length === ALL_WEEKDAYS.length} onClick={() => onChange({ ...period, weekdays: [] })}>Copiar para todos os dias</button>
      </div>
      <button type="button" className="btn btn-secondary btn-small item-remove" aria-label={`Remover período ${index + 1}`} onClick={onRemove}><Icon name="trash" />Remover período</button>
    </div>
  );
}

// Optional named periods with the exact times guests can book a table (site, API and WhatsApp bot); empty keeps every half hour of the opening hours.
export function TableSlotsEditor({ value, error, onChange }: TableSlotsEditorProps): ReactNode {
  const periods = value?.slots ?? [];
  const isPublic = value?.isPublicEnabled ?? true;
  function patchAt(index: number, next: TableSlotPeriod): void {
    onChange({ ...value, slots: periods.map((period, position) => (position === index ? next : period)) });
  }
  return (
    <section className="card" data-preview-field="tableBooking">
      <h2>Reserva de mesa</h2>
      <Toggle label="Reserva de mesa pelo site" isChecked={value?.isPublicEnabled ?? true} onChange={(isPublicEnabled) => onChange({ slots: periods, ...value, isPublicEnabled })} />
      <p className="muted">{isPublic ? 'Visitantes podem reservar mesa pelo site e pelo robô.' : 'Só hóspedes pedem refeições, pela área do hóspede e pelo WhatsApp. O site e o robô deixam de oferecer reserva de mesa; as reservas já feitas continuam na lista.'}</p>
      <h3>Horários</h3>
      <p className="muted">Sem períodos, o site e o robô oferecem todo meia hora dentro do funcionamento. Com períodos (Almoço, Jantar…), só esses horários são oferecidos, e só nos dias em que o restaurante abre. Os horários definidos aqui valem mesmo fora do horário de atendimento.</p>
      <div className="item-list">
        {periods.map((period, index) => (
          <PeriodRow key={index} period={period} index={index} onChange={(next) => patchAt(index, next)} onRemove={() => onChange({ ...value, slots: periods.filter((_, position) => position !== index) })} />
        ))}
      </div>
      {periods.length < MAXIMUM_PERIODS ? <button type="button" className="btn btn-secondary btn-small" onClick={() => onChange({ ...value, slots: [...periods, { label: '', times: [] }] })}><Icon name="plus" />Adicionar período</button> : null}
      {error ? <small className="field-error" role="alert">{error}</small> : null}
    </section>
  );
}
