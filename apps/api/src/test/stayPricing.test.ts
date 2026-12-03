// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHolidayCalendar } from '@adatechnology/holidays';
import { describe, expect, test } from 'bun:test';

import { NIGHT_PRICE_REASON } from '@/shared/booking/holidayPricing';
import { estimatePrice } from '@/shared/booking/packageBookingRules';
import { HOLIDAY_ADJUSTMENT_KIND, PRICING_MODE, type HolidayPricing, type PackagePricing } from '@/shared/booking/packageDetails.types';
import { MAXIMUM_STAY_NIGHTS, priceStay, toPriceEstimate } from '@/shared/booking/stayPricing';

const calendar = createHolidayCalendar({ extraHolidays: [{ date: '2030-07-09', name: 'Aniversário da cidade', kind: 'municipal' }] });
const surcharge = (overrides: Partial<HolidayPricing> = {}): HolidayPricing => ({ adjustment: { kind: HOLIDAY_ADJUSTMENT_KIND.PERCENT, percent: 50 }, ...overrides });
const WEEKDAY: PackagePricing = { mode: PRICING_MODE.WEEKDAY, weekdayPrices: [{ weekdays: [0, 1, 2, 3, 4], priceCents: 100_000, label: '' }, { weekdays: [5, 6], priceCents: 200_000, label: '' }], profiles: [] };
const PROFILE: PackagePricing = { mode: PRICING_MODE.PROFILE, weekdayPrices: [], profiles: [{ key: 'casal', label: 'Casal', priceCents: 300_001 }] };
const COMPOSITION: PackagePricing = {
  mode: PRICING_MODE.PROFILE, weekdayPrices: [], profiles: [],
  composition: { baseAdults: 2, baseCents: 200_000, extraAdults: [{ cents: 50_000 }], childRules: [], childEachCents: 30_000, babyCents: 0, petCents: 0 },
};
const stay = (overrides: Partial<Parameters<typeof priceStay>[0]> & { readonly pricing: PackagePricing }) => priceStay({
  isSeasonal: false, kind: 'lodging', checkIn: '2030-08-05', checkOut: '2030-08-07', calendar, ...overrides,
});

describe('priceStay: same numbers as before for a package without rules', () => {
  test('weekday, profile (pro rata) and composition equal estimatePrice to the cent', () => {
    const cases = [
      { pricing: WEEKDAY, checkIn: '2030-08-02', checkOut: '2030-08-06' },
      { pricing: PROFILE, checkIn: '2030-08-02', checkOut: '2030-08-04', optionKey: 'casal', baseNights: 2 },
      { pricing: PROFILE, checkIn: '2030-08-01', checkOut: '2030-08-05', optionKey: 'casal', baseNights: 2 },
      { pricing: COMPOSITION, checkIn: '2030-08-02', checkOut: '2030-08-04', party: { adults: 3, children: 2, babies: 0 } },
    ];
    for (const input of cases) {
      const expected = estimatePrice({ kind: 'lodging', ...input });
      const actual = priceStay({ isSeasonal: false, kind: 'lodging', calendar, ...input });
      expect(actual?.subtotalCents).toBe(expected?.totalCents);
      expect(actual?.nights.reduce((sum, night) => sum + night.cents, 0)).toBe(expected?.totalCents);
    }
  });

  test('a fixed-price package has no price, like before', () => {
    expect(stay({ pricing: { mode: PRICING_MODE.FIXED, weekdayPrices: [], profiles: [] } })).toBeUndefined();
  });

  test('a stay price spread over nights keeps every cent', () => {
    const result = stay({ pricing: PROFILE, optionKey: 'casal', checkIn: '2030-08-01', checkOut: '2030-08-04', baseNights: 3 });
    expect(result?.nights.map((night) => night.cents)).toEqual([100_001, 100_000, 100_000]);
    expect(result?.subtotalCents).toBe(300_001);
  });
});

describe('priceStay: rules by night', () => {
  test('season: nights priced by a season say so', () => {
    expect(stay({ pricing: WEEKDAY, isSeasonal: true })?.nights.map((night) => night.reason)).toEqual([NIGHT_PRICE_REASON.SEASON, NIGHT_PRICE_REASON.SEASON]);
  });

  test('holiday, eve and bridge nights follow the package rule; the others keep the base', () => {
    const rule = surcharge({ appliesToEve: true, appliesToBridge: true });
    const independence = stay({ pricing: WEEKDAY, holidayRule: rule, checkIn: '2030-09-06', checkOut: '2030-09-09' });
    expect(independence?.nights.map((night) => [night.reason, night.cents])).toEqual([
      [NIGHT_PRICE_REASON.EVE, 300_000], [NIGHT_PRICE_REASON.HOLIDAY, 300_000], [NIGHT_PRICE_REASON.BASE, 100_000],
    ]);
    expect(independence?.subtotalCents).toBe(700_000);
    const bridge = stay({ pricing: WEEKDAY, holidayRule: surcharge({ appliesToBridge: true }), checkIn: '2030-07-08', checkOut: '2030-07-09' });
    expect(bridge?.nights[0]).toMatchObject({ reason: NIGHT_PRICE_REASON.BRIDGE, cents: 150_000 });
  });

  test('a fixed night price replaces the night; without the rule nothing changes', () => {
    const fixed = surcharge({ adjustment: { kind: HOLIDAY_ADJUSTMENT_KIND.NIGHT_CENTS, cents: 400_000 } });
    expect(stay({ pricing: WEEKDAY, holidayRule: fixed, checkIn: '2030-09-07', checkOut: '2030-09-08' })?.subtotalCents).toBe(400_000);
    expect(stay({ pricing: WEEKDAY, checkIn: '2030-09-07', checkOut: '2030-09-08' })?.subtotalCents).toBe(200_000);
  });

  test('an event day keeps its price even on a holiday', () => {
    expect(stay({ pricing: WEEKDAY, kind: 'event', holidayRule: surcharge(), checkIn: '2030-09-07', checkOut: null })?.subtotalCents).toBe(200_000);
  });

  test('children ages through the composition: the lines are the party, the total follows the rule', () => {
    const party = { adults: 2, children: 2, babies: 1 };
    const result = stay({ pricing: COMPOSITION, party, holidayRule: surcharge(), checkIn: '2030-09-07', checkOut: '2030-09-08' });
    expect(result?.partyLines.map((line) => line.cents)).toEqual([200_000, 30_000, 0]);
    expect(result?.subtotalCents).toBe(345_000);
    expect(toPriceEstimate(result!).lines?.map((line) => line.cents)).toEqual([200_000, 30_000, 0, 115_000]);
    expect(toPriceEstimate(stay({ pricing: COMPOSITION, party, checkIn: '2030-09-02', checkOut: '2030-09-03' })!).lines).toHaveLength(3);
  });
});

describe('priceStay: bounds', () => {
  test('a stay longer than the cap is refused before anything is built', () => {
    expect(() => stay({ pricing: WEEKDAY, checkIn: '2030-08-05', checkOut: '9999-12-31' })).toThrow('no máximo');
    expect(() => stay({ pricing: WEEKDAY, checkIn: '2030-08-05', checkOut: '2030-10-05' })).toThrow('no máximo');
    expect(stay({ pricing: WEEKDAY, checkIn: '2030-08-05', checkOut: '2030-10-04' })?.nights).toHaveLength(MAXIMUM_STAY_NIGHTS);
  });
});
