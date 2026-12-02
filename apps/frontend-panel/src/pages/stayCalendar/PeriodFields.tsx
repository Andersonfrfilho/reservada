// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { Field } from '@/ui/Field';
import { SingleDatePicker } from '@/ui/dateRange/SingleDatePicker';

type PeriodFieldsProps = {
  readonly startsOn: string;
  readonly endsOn: string;
  readonly error: string | undefined;
  readonly onChange: (period: { readonly startsOn: string; readonly endsOn: string }) => void;
};

// First and last day (inclusive) with the house date picker; a first day after the last moves the last along.
export function PeriodFields({ startsOn, endsOn, error, onChange }: PeriodFieldsProps): ReactNode {
  return (
    <div className="form-grid">
      <Field label="Primeiro dia" hint="Vale para quem chega a partir deste dia." error={error}>
        {(props) => <SingleDatePicker id={props.id} isInvalid={props['aria-invalid']} describedBy={props['aria-describedby']} value={startsOn} isPastAllowed
          onChange={(value) => onChange({ startsOn: value, endsOn: endsOn === '' || endsOn < value ? value : endsOn })} />}
      </Field>
      <Field label="Último dia" hint="Inclusive; a estadia pode terminar depois.">
        {(props) => <SingleDatePicker id={props.id} describedBy={props['aria-describedby']} value={endsOn} isPastAllowed onChange={(value) => onChange({ startsOn, endsOn: value })} />}
      </Field>
    </div>
  );
}
