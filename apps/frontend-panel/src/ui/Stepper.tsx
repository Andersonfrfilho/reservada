// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useId, type ReactNode } from 'react';

import { Icon } from './Icon';

import './stepper.css';

type StepperProps = {
  readonly label: string;
  readonly hint?: string;
  readonly value: number;
  readonly minimum: number;
  readonly maximum: number;
  readonly unit: (value: number) => string;
  readonly onChange: (value: number) => void;
};

// A whole number chosen with - and +, so no native number box (spinner, locale commas, typed letters).
export function Stepper({ label, hint, value, minimum, maximum, unit, onChange }: StepperProps): ReactNode {
  const id = useId();
  return (
    <div className="field stepper-field">
      <span className="field-label" id={`${id}-label`}>{label}</span>
      <div className="stepper" role="group" aria-labelledby={`${id}-label`}>
        <button type="button" className="stepper-button" aria-label={`Menos: ${label}`} disabled={value <= minimum} onClick={() => onChange(value - 1)}><Icon name="minus" /></button>
        <output className="stepper-value" aria-live="polite"><strong>{value}</strong><span>{unit(value)}</span></output>
        <button type="button" className="stepper-button" aria-label={`Mais: ${label}`} disabled={value >= maximum} onClick={() => onChange(value + 1)}><Icon name="plus" /></button>
      </div>
      {hint ? <small>{hint}</small> : null}
    </div>
  );
}
