// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Pure module, re-exported by the panel. No external lookup: the owner types the address.
export const POSTAL_CODE_LENGTH = 8;

export function normalizePostalCode(raw: string): string {
  return raw.replace(/\D/g, '');
}

// Input mask applied while typing: 00000-000
export function maskPostalCode(raw: string): string {
  const digits = normalizePostalCode(raw).slice(0, POSTAL_CODE_LENGTH);
  return digits.length <= 5 ? digits : `${digits.slice(0, 5)}-${digits.slice(5)}`;
}

export function isValidPostalCode(raw: string): boolean {
  return normalizePostalCode(raw).length === POSTAL_CODE_LENGTH;
}
