// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { Field } from '@/ui/Field';

const MAXIMUM_DIGITS = 5;

type OptionalNumberFieldProps = {
  readonly label: string;
  readonly hint: string;
  readonly value: number | null;
  readonly onChange: (value: number | null) => void;
};

// Digits only; empty means "not set" (no limit, not shown).
export function OptionalNumberField({ label, hint, value, onChange }: OptionalNumberFieldProps): ReactNode {
  return (
    <Field label={label} hint={hint}>
      {(props) => (
        <input {...props} inputMode="numeric" autoComplete="off" placeholder="—" maxLength={MAXIMUM_DIGITS} value={value === null ? '' : String(value)}
          onChange={(event) => {
            const digits = event.target.value.replace(/\D/g, '');
            onChange(digits === '' || Number(digits) === 0 ? null : Number(digits));
          }} />
      )}
    </Field>
  );
}
