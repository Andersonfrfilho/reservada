// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReservationHold, StayQuoteView } from '../api/types';

// The promise of held dates is made only when the server's own rule (the one the request goes through) will place the hold.
export function isHoldQuote(quote: StayQuoteView | undefined): boolean {
  return quote?.status === 'priced' && quote.willHold;
}

export type HoldOutcome = 'hold' | 'request' | 'unknown';

// Before a quote exists a prepaid site cannot promise either outcome (held dates or a team-confirmed request); once it arrives the server's rule decides.
export function holdOutcomeOf(params: { readonly isPrepaidSite: boolean; readonly quote: StayQuoteView | undefined }): HoldOutcome {
  if (!params.isPrepaidSite) return 'request';
  if (params.quote === undefined) return 'unknown';
  return isHoldQuote(params.quote) ? 'hold' : 'request';
}

const INTRO_KEY_BY_OUTCOME: Readonly<Record<HoldOutcome, string>> = {
  hold: 'reservation.preReservation.introPrepaid',
  request: 'reservation.preReservation.intro',
  unknown: 'reservation.preReservation.introUndecided',
};

export function preReservationIntroKey(outcome: HoldOutcome): string {
  return INTRO_KEY_BY_OUTCOME[outcome];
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

// The form showed a discounted total but the hold came back above it: the contact had already used the offer, so the full price stands.
export function isDiscountMissingFromHold(params: { readonly quote: StayQuoteView | undefined; readonly hold: ReservationHold | undefined }): boolean {
  const { quote, hold } = params;
  if (quote?.status !== 'priced' || hold === undefined) return false;
  return quote.totalCents < quote.listPriceCents && hold.totalCents > quote.totalCents;
}
