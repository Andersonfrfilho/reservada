// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

export const TABLE_BOOKING_STEPS = [
  { id: 'table', label: 'Mesa' },
  { id: 'dishes', label: 'Pratos' },
  { id: 'review', label: 'Revisar' },
] as const;

export type TableBookingStep = (typeof TABLE_BOOKING_STEPS)[number]['id'];

export function TableBookingProgress({ step }: { readonly step: TableBookingStep }): ReactNode {
  const currentIndex = TABLE_BOOKING_STEPS.findIndex((candidate) => candidate.id === step);
  return (
    <ol className="step-track" aria-label="Etapas da reserva">
      {TABLE_BOOKING_STEPS.map((candidate, index) => (
        <li key={candidate.id} aria-current={index === currentIndex ? 'step' : undefined} className={index < currentIndex ? 'is-done' : index === currentIndex ? 'is-current' : undefined}>
          <span className="step-number" aria-hidden="true">{index + 1}</span>
          <span>{candidate.label}</span>
        </li>
      ))}
    </ol>
  );
}
