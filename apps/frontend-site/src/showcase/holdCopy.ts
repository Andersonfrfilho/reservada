// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { StayQuoteView } from '../api/types';

// The promise of held dates is made only when the server's own rule (the one the request goes through) will place the hold.
export function isHoldQuote(quote: StayQuoteView | undefined): boolean {
  return quote?.status === 'priced' && quote.willHold;
}

export function estimateMessageKey(estimate: { readonly isPrepaid: boolean; readonly discountLabel: string }): string {
  const hasDiscount = estimate.discountLabel !== '';
  if (estimate.isPrepaid) {
    if (!hasDiscount) return 'reservation.packageSummary.priceFirm';
    // Every discount is one use per person and the public quote cannot know the person (it would leak who used one): the final price is shown after sending.
    return 'reservation.packageSummary.priceFirmWithDiscountPerPerson';
  }
  return hasDiscount ? 'reservation.packageSummary.estimateWithDiscount' : 'reservation.packageSummary.estimate';
}
