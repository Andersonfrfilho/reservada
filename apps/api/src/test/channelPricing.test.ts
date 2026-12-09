// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { applyPortalMarkup, mergePortalCommissions } from '@/modules/channels/channelPricing';

describe('applyPortalMarkup (gross-up)', () => {
  test('0% sends the site price as is', () => {
    expect(applyPortalMarkup({ priceCents: 105_000, markupBasisPoints: 0 })).toBe(105_000);
  });

  test('18% on R$ 1.050,00 is R$ 1.280,49 and the company nets the site price after the commission', () => {
    const marked = applyPortalMarkup({ priceCents: 105_000, markupBasisPoints: 1800 });
    expect(marked).toBe(128_049);
    expect(Math.round(marked * 0.82)).toBe(105_000);
  });

  test('16% is price / 0,84, not price x 1,16', () => {
    expect(applyPortalMarkup({ priceCents: 100_000, markupBasisPoints: 1600 })).toBe(119_048);
  });

  test('rounds half up to whole cents', () => {
    expect(applyPortalMarkup({ priceCents: 1, markupBasisPoints: 2500 })).toBe(1); // 1,33
    expect(applyPortalMarkup({ priceCents: 2, markupBasisPoints: 2500 })).toBe(3); // 2,67
    expect(applyPortalMarkup({ priceCents: 3, markupBasisPoints: 2000 })).toBe(4); // 3,75
    expect(applyPortalMarkup({ priceCents: 3, markupBasisPoints: 5000 })).toBe(6); // exact
    expect(applyPortalMarkup({ priceCents: 3, markupBasisPoints: 3333 })).toBe(4); // 4,4998
    expect(Number.isInteger(applyPortalMarkup({ priceCents: 99_999, markupBasisPoints: 1234 }))).toBe(true);
  });

  test('the biggest accepted markup (50%) doubles the price', () => {
    expect(applyPortalMarkup({ priceCents: 123_456, markupBasisPoints: 5000 })).toBe(246_912);
  });
});

describe('mergePortalCommissions', () => {
  test('defaults when nothing was saved: Airbnb 16%, Booking 15%, Decolar 15%, Expedia empty', () => {
    expect(mergePortalCommissions(null).map((entry) => [entry.portal, entry.percentBasisPoints])).toEqual([['airbnb', 1600], ['booking_com', 1500], ['despegar', 1500], ['expedia', null]]);
  });

  test('a saved value (even an emptied one) wins over the default', () => {
    expect(mergePortalCommissions({ airbnb: 1700, despegar: null }).map((entry) => entry.percentBasisPoints)).toEqual([1700, 1500, null, null]);
  });
});
