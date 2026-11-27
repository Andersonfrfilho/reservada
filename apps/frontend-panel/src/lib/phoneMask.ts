// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
const MAXIMUM_PHONE_DIGITS = 11;

// Input mask applied while typing: (00) 00000-0000, or (00) 0000-0000 for a landline.
export function maskPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, MAXIMUM_PHONE_DIGITS);
  if (digits.length <= 2) return digits.length === 0 ? '' : `(${digits}`;
  const split = digits.length > 10 ? 7 : 6;
  const head = `(${digits.slice(0, 2)}) ${digits.slice(2, split)}`;
  return digits.length < split ? head : `${head}-${digits.slice(split)}`;
}

export function isValidPhone(raw: string): boolean {
  const length = raw.replace(/\D/g, '').length;
  return length === 10 || length === 11;
}

export function stripCountryCode(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  return digits.length > 11 && digits.startsWith('55') ? digits.slice(2) : digits;
}
