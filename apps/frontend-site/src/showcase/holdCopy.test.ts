// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import type { StayQuoteView } from '../api/types';
import { estimateMessageKey, isHoldQuote } from './holdCopy';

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
