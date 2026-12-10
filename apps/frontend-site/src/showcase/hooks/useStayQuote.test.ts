// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import type { StayQuoteView } from '../../api/types';
import { quoteForKey } from './useStayQuote';

const QUOTE = { status: 'priced', subtotalCents: 200_000, listPriceCents: 200_000, totalCents: 160_000, optionLabel: null, isPrepaidBookingEnabled: true, willHold: true, depositCents: 80_000, offer: null, coupon: null } as const satisfies StayQuoteView;

describe('quoteForKey: a quote is shown only for the request it answered', () => {
  test('the same request shows its quote', () => {
    expect(quoteForKey({ key: '{"a":1}', quote: QUOTE }, '{"a":1}')).toBe(QUOTE);
  });

  test('another request (while the next quote loads) shows nothing, so no stale copy or price', () => {
    expect(quoteForKey({ key: '{"a":1}', quote: QUOTE }, '{"a":2}')).toBeUndefined();
    expect(quoteForKey({ key: '{"a":1}', quote: QUOTE }, '')).toBeUndefined();
  });
});
