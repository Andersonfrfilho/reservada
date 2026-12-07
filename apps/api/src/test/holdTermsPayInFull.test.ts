// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { buildTerms } from '@/modules/reservations/holdTerms';
import type { PricedStayQuote } from '@/modules/quotes/quoteStay.types';

const quote = {
  status: 'priced', totalCents: 168_000, listPriceCents: 210_000, subtotalCents: 210_000, discountCents: 42_000, offer: null, coupon: null, depositCents: 84_000, balanceCents: 84_000,
  balanceDueOn: '2027-01-08', paymentMethods: ['pix', 'card'], holdExpiresAt: '2026-12-06T00:00:00.000Z', boletoHoldExpiresAt: null, securityDeposit: null,
} as unknown as PricedStayQuote;

describe('buildTerms: pay in full', () => {
  test('default keeps deposit, balance and due date', () => {
    const terms = buildTerms({ quote, paymentMethod: 'pix' });
    expect([terms.depositCents, terms.balanceCents, terms.balanceDueOn]).toEqual([84_000, 84_000, '2027-01-08']);
  });
  test('paying in full charges the whole total and leaves no balance', () => {
    const terms = buildTerms({ quote, paymentMethod: 'pix', isPayingInFull: true });
    expect([terms.paymentTotalCents, terms.depositCents, terms.balanceCents, terms.balanceDueOn]).toEqual([168_000, 168_000, 0, null]);
  });
});

describe('estimatePrice: single-price lodging with a fixed length', () => {
  test('is priced by the catalog price, pro rata for another length', async () => {
    const { estimatePrice } = await import('@/shared/booking/packageBookingRules');
    const pricing = { mode: 'fixed', weekdayPrices: [], profiles: [] } as never;
    const base = { pricing, kind: 'lodging', checkIn: '2027-08-13', baseNights: 2, basePriceCents: 450_000 } as const;
    expect(estimatePrice({ ...base, checkOut: '2027-08-15' })?.totalCents).toBe(450_000);
    expect(estimatePrice({ ...base, checkOut: '2027-08-16' })?.totalCents).toBe(675_000);
    expect(estimatePrice({ ...base, checkOut: '2027-08-15', basePriceCents: null })).toBeUndefined();
    expect(estimatePrice({ ...base, kind: 'event', checkOut: '2027-08-15' })).toBeUndefined();
  });
});
