// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { birthDateFromMask, formatBirthDate, maskBirthDate } from '@/lib/birthday';
import { focusNextField } from '@/lib/focusNext';

type BirthDateInputProps = { id: string; value: string; isInvalid?: boolean; describedBy?: string | undefined; onChange: (isoDate: string) => void };

// DD/MM/AAAA with the slashes put in as the person types; the value is the ISO date once it is complete and real, '' otherwise. A full date moves the focus on.
export function BirthDateInput({ id, value, isInvalid = false, describedBy, onChange }: BirthDateInputProps): ReactNode {
  const [text, setText] = useState(formatBirthDate(value));
  const shown = value !== '' && birthDateFromMask(text) !== value ? formatBirthDate(value) : text;
  const isIncomplete = shown.length === 10 && birthDateFromMask(shown) === '';

  function handleChange(typed: string, element: HTMLInputElement): void {
    const masked = maskBirthDate(typed);
    setText(masked);
    const isoDate = birthDateFromMask(masked);
    onChange(isoDate);
    if (isoDate !== '') focusNextField(element);
  }

  return (
    <input id={id} inputMode="numeric" autoComplete="off" placeholder="DD/MM/AAAA" maxLength={10} value={shown} aria-invalid={isInvalid || isIncomplete} aria-describedby={describedBy}
      onChange={(event) => handleChange(event.target.value, event.currentTarget)} />
  );
}
