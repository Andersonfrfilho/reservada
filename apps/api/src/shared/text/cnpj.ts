// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Pure module: the panel re-exports it, so client and server share one CNPJ rule.
export const CNPJ_LENGTH = 14;

export function normalizeCnpj(raw: string): string {
  return raw.replace(/\D/g, '');
}

const FIRST_WEIGHTS = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] as const;
const SECOND_WEIGHTS = [6, ...FIRST_WEIGHTS] as const;

function checkDigit(digits: string, weights: readonly number[]): number {
  const sum = weights.reduce((total, weight, index) => total + Number(digits[index]) * weight, 0);
  const remainder = sum % 11;
  return remainder < 2 ? 0 : 11 - remainder;
}

// Input mask applied while typing: 00.000.000/0000-00
export function maskCnpj(raw: string): string {
  const digits = normalizeCnpj(raw).slice(0, CNPJ_LENGTH);
  const parts = [digits.slice(0, 2), digits.slice(2, 5), digits.slice(5, 8), digits.slice(8, 12), digits.slice(12)];
  const [first = '', second = '', third = '', fourth = '', fifth = ''] = parts;
  let masked = first;
  if (second) masked += `.${second}`;
  if (third) masked += `.${third}`;
  if (fourth) masked += `/${fourth}`;
  if (fifth) masked += `-${fifth}`;
  return masked;
}

// Accepts masked or plain input; rejects wrong length, repeated digits and bad check digits.
export function isValidCnpj(raw: string): boolean {
  const digits = normalizeCnpj(raw);
  if (digits.length !== CNPJ_LENGTH || /^(\d)\1+$/.test(digits)) return false;
  return checkDigit(digits, FIRST_WEIGHTS) === Number(digits[12]) && checkDigit(digits, SECOND_WEIGHTS) === Number(digits[13]);
}
