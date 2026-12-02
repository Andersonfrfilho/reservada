// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { centsToMasked, maskCurrencyInput, parseCurrencyInput } from '@/lib/format';

type MoneyInputProps = { readonly id: string; readonly cents: number; readonly onChange: (cents: number) => void; readonly describedBy?: string | undefined };

// R$ typed as digits (the mask fills the comma): "450000" reads "R$ 4.500,00".
export function MoneyInput({ id, cents, onChange, describedBy }: MoneyInputProps): ReactNode {
  return (
    <input id={id} inputMode="numeric" autoComplete="off" aria-describedby={describedBy} value={centsToMasked(cents)}
      onChange={(event) => onChange(parseCurrencyInput(maskCurrencyInput(event.target.value)))} />
  );
}
