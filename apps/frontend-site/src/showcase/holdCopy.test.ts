// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import type { StayQuoteView } from '../api/types';
import { estimateMessageKey, isHoldQuote, quoteContactOf } from './holdCopy';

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
    expect(estimateMessageKey({ isPrepaid: false, discountLabel: '', isContactKnown: true })).toBe('reservation.packageSummary.estimate');
    expect(estimateMessageKey({ isPrepaid: false, discountLabel: 'Oferta', isContactKnown: false })).toBe('reservation.packageSummary.estimateWithDiscount');
  });

  test('a hold with a discount is firm only once the contact is known', () => {
    expect(estimateMessageKey({ isPrepaid: true, discountLabel: 'Oferta', isContactKnown: true })).toBe('reservation.packageSummary.priceFirmWithDiscount');
    expect(estimateMessageKey({ isPrepaid: true, discountLabel: 'Oferta', isContactKnown: false })).toBe('reservation.packageSummary.priceFirmWithDiscountPerPerson');
    expect(estimateMessageKey({ isPrepaid: true, discountLabel: '', isContactKnown: false })).toBe('reservation.packageSummary.priceFirm');
  });
});

describe('quoteContactOf', () => {
  test('nothing until the phone is complete; digits only; the e-mail only when valid', () => {
    expect(quoteContactOf({ guestPhone: '(11) 9999', guestEmail: '' })).toBeUndefined();
    expect(quoteContactOf({ guestPhone: '(11) 99999-0000', guestEmail: '' })).toEqual({ contactPhone: '11999990000' });
    expect(quoteContactOf({ guestPhone: '(11) 99999-0000', guestEmail: 'invalido' })).toEqual({ contactPhone: '11999990000' });
    expect(quoteContactOf({ guestPhone: '(11) 99999-0000', guestEmail: ' a@b.co ' })).toEqual({ contactPhone: '11999990000', contactEmail: 'a@b.co' });
  });
});
