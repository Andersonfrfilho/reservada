// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { t } from '../../i18n/messages';
import { birthDateFromMask, formatBirthDate, maskBirthDate } from '../../lib/birthday';
import { focusNext } from '../../lib/focusNext';

type BirthDateInputProps = { readonly id: string; readonly value: string; readonly nextId?: string; readonly isInvalid?: boolean; readonly describedBy?: string; readonly onChange: (isoDate: string) => void };

// DD/MM/AAAA with the slashes put in as the person types; the value is the ISO date once it is complete and real, '' otherwise. A full date moves the focus to `nextId`.
export function BirthDateInput({ id, value, nextId, isInvalid = false, describedBy, onChange }: BirthDateInputProps): ReactNode {
  const [text, setText] = useState(formatBirthDate(value));
  const shown = value !== '' && birthDateFromMask(text) !== value ? formatBirthDate(value) : text;
  const isIncomplete = shown.length === 10 && birthDateFromMask(shown) === '';

  function handleChange(typed: string): void {
    const masked = maskBirthDate(typed);
    setText(masked);
    const isoDate = birthDateFromMask(masked);
    onChange(isoDate);
    if (isoDate !== '' && nextId !== undefined) focusNext(nextId);
  }

  return (
    <input id={id} inputMode="numeric" autoComplete="bday" placeholder={t('booking.birthDate.placeholder')} maxLength={10} value={shown} aria-invalid={isInvalid || isIncomplete} {...(describedBy ? { 'aria-describedby': describedBy } : {})}
      onChange={(event) => handleChange(event.target.value)} />
  );
}
