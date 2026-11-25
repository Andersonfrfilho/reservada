// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { maskPhone } from '../lib/phoneMask';
import type { FieldErrors, ReservationFormValues } from '../lib/reservationValidation';
import { FormField } from './FormField';

type ContactFieldsProps = {
  readonly values: ReservationFormValues;
  readonly errors: FieldErrors;
  readonly onChange: <TKey extends keyof ReservationFormValues>(key: TKey, value: ReservationFormValues[TKey]) => void;
};

export function ContactFields({ values, errors, onChange }: ContactFieldsProps): ReactNode {
  return (
    <>
      <FormField id="guestName" label="Seu nome" error={errors.guestName}>
        {(describedBy) => (
          <input id="guestName" type="text" autoComplete="name" required value={values.guestName} aria-invalid={errors.guestName !== undefined} aria-describedby={describedBy} onChange={(event) => onChange('guestName', event.target.value)} />
        )}
      </FormField>
      <div className="field-grid field-grid-2">
        <FormField id="guestPhone" label="WhatsApp" error={errors.guestPhone} hint="Com DDD. Vamos responder por aqui.">
          {(describedBy) => (
            <input id="guestPhone" type="tel" inputMode="tel" autoComplete="tel-national" placeholder="(35) 99999-9999" required value={values.guestPhone} aria-invalid={errors.guestPhone !== undefined} aria-describedby={describedBy} onChange={(event) => onChange('guestPhone', maskPhone(event.target.value))} />
          )}
        </FormField>
        <FormField id="guestEmail" label="E-mail" error={errors.guestEmail}>
          {(describedBy) => (
            <input id="guestEmail" type="email" autoComplete="email" required value={values.guestEmail} aria-invalid={errors.guestEmail !== undefined} aria-describedby={describedBy} onChange={(event) => onChange('guestEmail', event.target.value)} />
          )}
        </FormField>
      </div>
    </>
  );
}
