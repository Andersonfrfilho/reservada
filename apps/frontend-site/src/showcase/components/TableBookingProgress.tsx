// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { t } from '../../i18n/messages';

export const TABLE_BOOKING_STEPS = [
  { id: 'table', labelKey: 'table.progress.table' },
  { id: 'dishes', labelKey: 'table.progress.dishes' },
  { id: 'review', labelKey: 'table.progress.review' },
] as const;

export type TableBookingStep = (typeof TABLE_BOOKING_STEPS)[number]['id'];

export function TableBookingProgress({ step }: { readonly step: TableBookingStep }): ReactNode {
  const currentIndex = TABLE_BOOKING_STEPS.findIndex((candidate) => candidate.id === step);
  return (
    <ol className="step-track" aria-label={t('table.progress.label')}>
      {TABLE_BOOKING_STEPS.map((candidate, index) => (
        <li key={candidate.id} aria-current={index === currentIndex ? 'step' : undefined} className={index < currentIndex ? 'is-done' : index === currentIndex ? 'is-current' : undefined}>
          <span className="step-number" aria-hidden="true">{index + 1}</span>
          <span>{t(candidate.labelKey)}</span>
        </li>
      ))}
    </ol>
  );
}
