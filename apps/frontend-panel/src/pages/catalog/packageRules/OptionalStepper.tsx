// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { Stepper } from '@/ui/Stepper';

type OptionalStepperProps = {
  readonly label: string;
  readonly hint: string;
  readonly value: number | null;
  readonly maximum: number;
  readonly emptyLabel: string;
  readonly unit: (value: number) => string;
  readonly onChange: (value: number | null) => void;
};

// A number that may be absent: zero is "not set" (shown with its own word), so there is no extra switch to find.
export function OptionalStepper({ label, hint, value, maximum, emptyLabel, unit, onChange }: OptionalStepperProps): ReactNode {
  return (
    <Stepper label={label} hint={hint} value={value ?? 0} minimum={0} maximum={maximum}
      unit={(current) => (current === 0 ? emptyLabel : unit(current))} onChange={(next) => onChange(next === 0 ? null : next)} />
  );
}
