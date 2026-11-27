// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { GENDER_LABEL, GENDERS, type Gender } from '../../lib/welcome';
import { SelectMenu, type SelectOption } from './SelectMenu';

const GENDER_OPTIONS: readonly SelectOption[] = [{ id: '', label: 'Prefiro não informar' }, ...GENDERS.map((gender) => ({ id: gender, label: GENDER_LABEL[gender] }))];

type GenderPickerProps = { readonly id: string; readonly label: string; readonly value: Gender | ''; readonly onChange: (value: Gender | '') => void };

// Feminino, Masculino, Outro or "Prefiro não informar" (the default, nothing stored).
export function GenderPicker({ id, label, value, onChange }: GenderPickerProps): ReactNode {
  return <SelectMenu id={id} label={label} value={value} options={GENDER_OPTIONS} onChange={(next) => onChange(next as Gender | '')} />;
}
