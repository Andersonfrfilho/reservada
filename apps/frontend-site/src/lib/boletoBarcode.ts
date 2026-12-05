// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// The boleto's bar code drawn on the page: the 44 digits (given by the gateway, or rebuilt from the 47-digit line) in Interleaved 2 of 5, the FEBRABAN standard.

// Line (47 digits) → bar code (44): bank, currency, general check digit, due factor and value, then the free field without the three field check digits.
export function barcodeFromLine(line: string): string | undefined {
  const digits = line.replace(/\D/g, '');
  if (digits.length !== 47) return undefined;
  return `${digits.slice(0, 4)}${digits.slice(32, 33)}${digits.slice(33, 47)}${digits.slice(4, 9)}${digits.slice(10, 20)}${digits.slice(21, 31)}`;
}

const PATTERNS = ['nnwwn', 'wnnnw', 'nwnnw', 'wwnnn', 'nnwnw', 'wnwnn', 'nwwnn', 'nnnww', 'wnnwn', 'nwnwn'] as const;
const WIDE = 3;

// Bars as `{x, width}` in narrow-bar units, plus the total width. Even digit count only (44 is).
export function interleaved2of5(digits: string): { readonly bars: readonly { readonly x: number; readonly width: number }[]; readonly width: number } | undefined {
  if (!/^\d+$/.test(digits) || digits.length % 2 !== 0) return undefined;
  const bars: { x: number; width: number }[] = [];
  let x = 0;
  const push = (isBar: boolean, size: number): void => {
    if (isBar) bars.push({ x, width: size });
    x += size;
  };
  // Start: narrow bar, narrow space, narrow bar, narrow space.
  push(true, 1); push(false, 1); push(true, 1); push(false, 1);
  for (let index = 0; index < digits.length; index += 2) {
    const barPattern = PATTERNS[Number(digits[index])] ?? PATTERNS[0];
    const spacePattern = PATTERNS[Number(digits[index + 1])] ?? PATTERNS[0];
    for (let element = 0; element < 5; element += 1) {
      push(true, barPattern[element] === 'w' ? WIDE : 1);
      push(false, spacePattern[element] === 'w' ? WIDE : 1);
    }
  }
  // Stop: wide bar, narrow space, narrow bar.
  push(true, WIDE); push(false, 1); push(true, 1);
  return { bars, width: x };
}
