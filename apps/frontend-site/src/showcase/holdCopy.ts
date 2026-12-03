// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { StayQuoteView } from '../api/types';

const MINIMUM_CONTACT_PHONE_DIGITS = 10;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// The promise of held dates is made only when the server's own rule (the one the request goes through) will place the hold.
export function isHoldQuote(quote: StayQuoteView | undefined): boolean {
  return quote?.status === 'priced' && quote.willHold;
}

// The contact the quote may use to apply the one-use-per-person rule; undefined while the phone is not complete.
export function quoteContactOf(values: { readonly guestPhone: string; readonly guestEmail: string }): { readonly contactPhone: string; readonly contactEmail?: string } | undefined {
  const digits = values.guestPhone.replace(/\D/g, '');
  if (digits.length < MINIMUM_CONTACT_PHONE_DIGITS) return undefined;
  const email = values.guestEmail.trim();
  return EMAIL_PATTERN.test(email) ? { contactPhone: digits, contactEmail: email } : { contactPhone: digits };
}

export function estimateMessageKey(estimate: { readonly isPrepaid: boolean; readonly discountLabel: string; readonly isContactKnown: boolean }): string {
  const hasDiscount = estimate.discountLabel !== '';
  if (estimate.isPrepaid) {
    if (!hasDiscount) return 'reservation.packageSummary.priceFirm';
    return estimate.isContactKnown ? 'reservation.packageSummary.priceFirmWithDiscount' : 'reservation.packageSummary.priceFirmWithDiscountPerPerson';
  }
  return hasDiscount ? 'reservation.packageSummary.estimateWithDiscount' : 'reservation.packageSummary.estimate';
}
