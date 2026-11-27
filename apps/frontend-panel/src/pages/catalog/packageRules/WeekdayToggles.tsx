// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

const WEEKDAY_LABELS = [
  { day: 1, short: 'Seg', long: 'segunda' }, { day: 2, short: 'Ter', long: 'terça' }, { day: 3, short: 'Qua', long: 'quarta' },
  { day: 4, short: 'Qui', long: 'quinta' }, { day: 5, short: 'Sex', long: 'sexta' }, { day: 6, short: 'Sáb', long: 'sábado' },
  { day: 0, short: 'Dom', long: 'domingo' },
] as const;

type WeekdayTogglesProps = { readonly label: string; readonly values: readonly number[]; readonly onChange: (values: number[]) => void };

// Seven pressed/unpressed buttons (no native checkbox): Monday first, as people read a week.
export function WeekdayToggles({ label, values, onChange }: WeekdayTogglesProps): ReactNode {
  function handleToggle(day: number): void {
    onChange(values.includes(day) ? values.filter((value) => value !== day) : [...values, day].sort((left, right) => left - right));
  }
  return (
    <div className="weekday-toggles" role="group" aria-label={label}>
      {WEEKDAY_LABELS.map((entry) => (
        <button key={entry.day} type="button" className="weekday-toggle" aria-pressed={values.includes(entry.day)} aria-label={entry.long} onClick={() => handleToggle(entry.day)}>{entry.short}</button>
      ))}
    </div>
  );
}
