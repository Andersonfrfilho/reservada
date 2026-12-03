// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import type { StayQuoteView } from '../api/types';
import { estimateMessageKey, holdOutcomeOf, isDiscountMissingFromHold, isHoldQuote, preReservationIntroKey } from './holdCopy';

const PRICED = { status: 'priced', subtotalCents: 200_000, listPriceCents: 200_000, totalCents: 160_000, optionLabel: null, isPrepaidBookingEnabled: true, willHold: true, depositCents: 80_000, offer: null, coupon: null } as const satisfies StayQuoteView;

describe('isHoldQuote: the promise of held dates follows the server', () => {
  test('only a priced quote the server will hold', () => {
    expect(isHoldQuote(PRICED)).toBe(true);
    expect(isHoldQuote({ ...PRICED, willHold: false })).toBe(false);
    expect(isHoldQuote({ status: 'on_request' })).toBe(false);
    expect(isHoldQuote(undefined)).toBe(false);
  });
});

describe('estimateMessageKey', () => {
  test('a request that will not hold keeps the team-confirms copy', () => {
    expect(estimateMessageKey({ isPrepaid: false, discountLabel: '' })).toBe('reservation.packageSummary.estimate');
    expect(estimateMessageKey({ isPrepaid: false, discountLabel: 'Oferta' })).toBe('reservation.packageSummary.estimateWithDiscount');
  });

  test('a hold with a discount is subject to one use per person; the final price comes after sending', () => {
    expect(estimateMessageKey({ isPrepaid: true, discountLabel: 'Oferta' })).toBe('reservation.packageSummary.priceFirmWithDiscountPerPerson');
    expect(estimateMessageKey({ isPrepaid: true, discountLabel: '' })).toBe('reservation.packageSummary.priceFirm');
  });
});

describe('holdOutcomeOf and the pre-reservation intro', () => {
  test('a site that is not prepaid keeps the team-confirms copy, quote or not', () => {
    expect(holdOutcomeOf({ isPrepaidSite: false, quote: undefined })).toBe('request');
    expect(holdOutcomeOf({ isPrepaidSite: false, quote: PRICED })).toBe('request');
    expect(preReservationIntroKey('request')).toBe('reservation.preReservation.intro');
  });

  test('a prepaid site promises nothing until the quote arrives', () => {
    const outcome = holdOutcomeOf({ isPrepaidSite: true, quote: undefined });
    expect(outcome).toBe('unknown');
    expect(preReservationIntroKey(outcome)).toBe('reservation.preReservation.introUndecided');
  });

  test('once the quote arrives, willHold decides', () => {
    expect(holdOutcomeOf({ isPrepaidSite: true, quote: PRICED })).toBe('hold');
    expect(preReservationIntroKey('hold')).toBe('reservation.preReservation.introPrepaid');
    expect(holdOutcomeOf({ isPrepaidSite: true, quote: { ...PRICED, willHold: false } })).toBe('request');
    expect(holdOutcomeOf({ isPrepaidSite: true, quote: { status: 'on_request' } })).toBe('request');
  });
});

describe('isDiscountMissingFromHold', () => {
  const DISCOUNTED = { ...PRICED, offer: { name: 'Oferta', discountCents: 40_000 } } as const satisfies StayQuoteView;
  const hold = (totalCents: number) => ({ expiresAt: null, paymentMethod: 'pix', totalCents, depositCents: totalCents / 2, balanceCents: totalCents / 2, balanceDueOn: null }) as const;

  test('true when the screen showed a discount and the hold came back at full price', () => {
    expect(isDiscountMissingFromHold({ quote: DISCOUNTED, hold: hold(200_000) })).toBe(true);
  });
  test('false when the hold kept the discounted total', () => {
    expect(isDiscountMissingFromHold({ quote: DISCOUNTED, hold: hold(160_000) })).toBe(false);
  });
  test('false when no discount was shown, no hold came back or the quote was not priced', () => {
    expect(isDiscountMissingFromHold({ quote: { ...PRICED, totalCents: 200_000 }, hold: hold(200_000) })).toBe(false);
    expect(isDiscountMissingFromHold({ quote: DISCOUNTED, hold: undefined })).toBe(false);
    expect(isDiscountMissingFromHold({ quote: { status: 'on_request' }, hold: hold(200_000) })).toBe(false);
  });
});
