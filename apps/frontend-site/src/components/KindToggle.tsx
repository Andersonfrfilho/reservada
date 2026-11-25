// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { ReservationKind } from '../api/types';

const OPTIONS: ReadonlyArray<{ readonly value: ReservationKind; readonly label: string }> = [
  { value: 'lodging', label: 'Hospedagem' },
  { value: 'event', label: 'Evento' },
];

type KindToggleProps = {
  readonly value: ReservationKind;
  readonly onChange: (kind: ReservationKind) => void;
};

export function KindToggle({ value, onChange }: KindToggleProps): ReactNode {
  return (
    <fieldset className="kind-toggle">
      <legend>O que você quer reservar?</legend>
      <div className="segmented">
        {OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            className={option.value === value ? 'segment is-active' : 'segment'}
            aria-pressed={option.value === value}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
