// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { randomInt } from 'node:crypto';

import { GENERATED_CODE_ALPHABET, GENERATED_CODE_LENGTH } from './campaign.constant';

export function normalizeCouponCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

export function generateCouponCode(): string {
  return Array.from({ length: GENERATED_CODE_LENGTH }, () => GENERATED_CODE_ALPHABET[randomInt(GENERATED_CODE_ALPHABET.length)]).join('');
}

// Both ends are inclusive calendar days in the company time zone; an open end never expires.
export function isWithinWindow(params: { readonly today: string; readonly validFrom: string | null; readonly validTo: string | null }): boolean {
  if (params.validFrom !== null && params.today < params.validFrom) return false;
  return params.validTo === null || params.today <= params.validTo;
}

export function applyDiscount(params: { readonly priceCents: number; readonly discountPercent: number }): number {
  return Math.round(params.priceCents * (100 - params.discountPercent) / 100);
}
