// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Pure module: the site imports it too, so the CPF rule has one source for client and server.
export const CPF_LENGTH = 11;

export function normalizeCpf(raw: string): string {
  return raw.replace(/\D/g, '');
}

function checkDigit(digits: string, length: number): number {
  let sum = 0;
  for (let index = 0; index < length; index += 1) sum += Number(digits[index]) * (length + 1 - index);
  const remainder = (sum * 10) % 11;
  return remainder === 10 ? 0 : remainder;
}

// Input mask applied while typing: 000.000.000-00
export function maskCpf(raw: string): string {
  const digits = normalizeCpf(raw).slice(0, CPF_LENGTH);
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)}.${digits.slice(3)}`;
  if (digits.length <= 9) return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6)}`;
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
}

// Accepts masked or plain input; rejects wrong length, repeated digits (000.000.000-00 passes the arithmetic) and bad check digits.
export function isValidCpf(raw: string): boolean {
  const digits = normalizeCpf(raw);
  if (digits.length !== CPF_LENGTH || /^(\d)\1+$/.test(digits)) return false;
  return checkDigit(digits, 9) === Number(digits[9]) && checkDigit(digits, 10) === Number(digits[10]);
}

// Display form built from the last 3 digits only: ***.***.**9-01
export function maskCpfFromLastDigits(lastDigits: string): string {
  return `***.***.**${lastDigits.slice(0, 1)}-${lastDigits.slice(1)}`;
}
