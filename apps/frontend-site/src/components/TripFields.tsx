// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { FieldErrors, ReservationFormValues } from '../lib/reservationValidation';
import { todayIso } from '../lib/format';
import { FormField } from './FormField';

type TripFieldsProps = {
  readonly values: ReservationFormValues;
  readonly errors: FieldErrors;
  readonly onChange: <TKey extends keyof ReservationFormValues>(key: TKey, value: ReservationFormValues[TKey]) => void;
};

export function TripFields({ values, errors, onChange }: TripFieldsProps): ReactNode {
  const isLodging = values.kind === 'lodging';
  const today = todayIso();
  return (
    <div className="field-grid">
      <FormField id="checkIn" label={isLodging ? 'Entrada' : 'Data do evento'} error={errors.checkIn}>
        {(describedBy) => (
          <input id="checkIn" type="date" min={today} required value={values.checkIn} aria-invalid={errors.checkIn !== undefined} aria-describedby={describedBy} onChange={(event) => onChange('checkIn', event.target.value)} />
        )}
      </FormField>
      <FormField id="checkOut" label={isLodging ? 'Saída' : 'Término (opcional)'} error={errors.checkOut}>
        {(describedBy) => (
          <input id="checkOut" type="date" min={values.checkIn === '' ? today : values.checkIn} required={isLodging} value={values.checkOut} aria-invalid={errors.checkOut !== undefined} aria-describedby={describedBy} onChange={(event) => onChange('checkOut', event.target.value)} />
        )}
      </FormField>
      <FormField id="guests" label="Número de pessoas" error={errors.guests}>
        {(describedBy) => (
          <input id="guests" type="number" inputMode="numeric" min={1} max={500} required value={values.guests} aria-invalid={errors.guests !== undefined} aria-describedby={describedBy} onChange={(event) => onChange('guests', event.target.value)} />
        )}
      </FormField>
    </div>
  );
}
