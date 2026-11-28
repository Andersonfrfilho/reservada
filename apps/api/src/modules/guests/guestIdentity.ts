// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHmac, timingSafeEqual } from 'node:crypto';

import { canonicalPhone, normalizePhone } from '@/shared/text/formatters';

export const BRAZIL_MOBILE = /^55\d{2}9\d{8}$/;

// Same digits the account stores: country code + ninth digit, so both ways of typing a mobile land on one account.
export function canonicalGuestPhone(raw: string): string | undefined {
  const phone = normalizePhone(raw);
  return phone === undefined ? undefined : canonicalPhone(phone);
}

export function hashGuestCpf(params: { readonly pepper: string; readonly phone: string; readonly cpfDigits: string }): string {
  return createHmac('sha256', params.pepper).update(`${params.phone}:${params.cpfDigits}`).digest('hex');
}

export function lastCpfDigits(cpfDigits: string): string {
  return cpfDigits.slice(-3);
}

// Both inputs are fixed-size hex digests, so the comparison never leaks length.
export function isSameDigest(left: string, right: string): boolean {
  const leftBytes = Buffer.from(left, 'hex');
  const rightBytes = Buffer.from(right, 'hex');
  return leftBytes.length === rightBytes.length && timingSafeEqual(leftBytes, rightBytes);
}
