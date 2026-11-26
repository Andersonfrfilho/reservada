// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
function checkDigit(digits: readonly number[]): number {
  const sum = digits.reduce((total, digit, index) => total + digit * (digits.length + 1 - index), 0);
  const remainder = (sum * 10) % 11;
  return remainder === 10 ? 0 : remainder;
}

// Fictional but arithmetically valid CPF, derived from a seed (never a real person's number).
export function buildValidCpf(seed: number): string {
  const base = String(100_000_000 + seed * 7919).slice(0, 9).split('').map(Number);
  const first = checkDigit(base);
  const second = checkDigit([...base, first]);
  return [...base, first, second].join('');
}
