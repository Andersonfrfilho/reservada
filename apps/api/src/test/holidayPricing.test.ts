// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { createHolidayCalendar } from '@adatechnology/holidays';

import { pricingSchema, readPackageDetails } from '@/modules/catalog/packageDetails.schema';
import { expandTenantHolidays } from '@/modules/holidays/holidayCalendar.provider';
import { occasionOf } from '@/shared/time/holidays';
import { priceNights, NIGHT_PRICE_REASON } from '@/shared/booking/holidayPricing';
import { HOLIDAY_ADJUSTMENT_KIND, type HolidayPricing } from '@/shared/booking/packageDetails.types';

const BASE_CENTS = 100_000;
const national = createHolidayCalendar();
const surcharge = (overrides: Partial<HolidayPricing> = {}): HolidayPricing => ({ adjustment: { kind: HOLIDAY_ADJUSTMENT_KIND.PERCENT, percent: 20 }, ...overrides });
const nightsOf = (dates: readonly string[]) => dates.map((date) => ({ date, baseCents: BASE_CENTS }));
const reasonsOf = (result: ReturnType<typeof priceNights>) => result.lines.map((line) => line.reason);

describe('priceNights', () => {
  test('a package without the rule keeps every night at its base price, whatever the calendar', () => {
    const result = priceNights({ nights: nightsOf(['2026-04-20', '2026-04-21']), calendar: national });
    expect(result.lines.map((line) => line.cents)).toEqual([BASE_CENTS, BASE_CENTS]);
    expect(reasonsOf(result)).toEqual([NIGHT_PRICE_REASON.BASE, NIGHT_PRICE_REASON.BASE]);
    expect(result.totalCents).toBe(2 * BASE_CENTS);
  });

  test('a season night without the rule is reported as season', () => {
    const result = priceNights({ nights: [{ date: '2026-04-21', baseCents: 5_000, isSeasonal: true }], calendar: national });
    expect(result.lines[0]).toMatchObject({ reason: NIGHT_PRICE_REASON.SEASON, cents: 5_000 });
  });

  test('the night of a national holiday takes the percent surcharge, with the holiday name', () => {
    const result = priceNights({ nights: nightsOf(['2026-04-21']), calendar: national, rule: surcharge() });
    expect(result.lines[0]).toMatchObject({ reason: NIGHT_PRICE_REASON.HOLIDAY, cents: 120_000, baseCents: BASE_CENTS, holidayName: 'Tiradentes' });
  });

  test('a fixed night price replaces the regular price on a holiday night', () => {
    const rule = surcharge({ adjustment: { kind: HOLIDAY_ADJUSTMENT_KIND.NIGHT_CENTS, cents: 250_000 } });
    expect(priceNights({ nights: nightsOf(['2026-12-25']), calendar: national, rule }).totalCents).toBe(250_000);
  });

  test('the eve is charged only when the package asks for it', () => {
    expect(reasonsOf(priceNights({ nights: nightsOf(['2026-04-20']), calendar: national, rule: surcharge() }))).toEqual([NIGHT_PRICE_REASON.BASE]);
    const withEve = priceNights({ nights: nightsOf(['2026-04-20']), calendar: national, rule: surcharge({ appliesToEve: true }) });
    expect(withEve.lines[0]).toMatchObject({ reason: NIGHT_PRICE_REASON.EVE, cents: 120_000, holidayName: 'Tiradentes' });
  });

  test('the eve of 1 January is found across the year change', () => {
    const result = priceNights({ nights: nightsOf(['2026-12-31']), calendar: createHolidayCalendar(), rule: surcharge({ appliesToEve: true }) });
    expect(reasonsOf(result)).toEqual([NIGHT_PRICE_REASON.EVE]);
  });

  test('the bridge day (Friday after a Thursday holiday) is charged only when the package asks for it', () => {
    expect(reasonsOf(priceNights({ nights: nightsOf(['2026-01-02']), calendar: national, rule: surcharge({ appliesToEve: true }) }))).toEqual([NIGHT_PRICE_REASON.BASE]);
    const withBridge = priceNights({ nights: nightsOf(['2026-01-02']), calendar: national, rule: surcharge({ appliesToBridge: true }) });
    expect(withBridge.lines[0]).toMatchObject({ reason: NIGHT_PRICE_REASON.BRIDGE, cents: 120_000 });
  });

  test('the bridge day of 31 December (Monday before a Tuesday 1 January) is found under the next year', () => {
    const result = priceNights({ nights: nightsOf(['2029-12-31']), calendar: national, rule: surcharge({ appliesToBridge: true }) });
    expect(reasonsOf(result)).toEqual([NIGHT_PRICE_REASON.BRIDGE]);
    expect(reasonsOf(priceNights({ nights: nightsOf(['2029-12-31']), calendar: national, rule: surcharge() }))).toEqual([NIGHT_PRICE_REASON.BASE]);
  });

  test('a stay mixes reasons night by night and sums them in cents', () => {
    const result = priceNights({ nights: nightsOf(['2026-04-19', '2026-04-20', '2026-04-21']), calendar: national, rule: surcharge({ appliesToEve: true }) });
    expect(reasonsOf(result)).toEqual([NIGHT_PRICE_REASON.BASE, NIGHT_PRICE_REASON.EVE, NIGHT_PRICE_REASON.HOLIDAY]);
    expect(result.totalCents).toBe(BASE_CENTS + 120_000 + 120_000);
  });

  test('percent surcharge rounds to whole cents', () => {
    const result = priceNights({ nights: [{ date: '2026-04-21', baseCents: 333 }], calendar: national, rule: surcharge({ adjustment: { kind: HOLIDAY_ADJUSTMENT_KIND.PERCENT, percent: 15 } }) });
    expect(result.totalCents).toBe(383);
  });
});

describe('company holidays and the optional national ones', () => {
  const municipal = [{ date: '2026-07-09', name: 'Aniversário da cidade', isRecurring: false }];

  test('a municipal holiday is a holiday night, its eve and its bridge day', () => {
    const calendar = createHolidayCalendar({ extraHolidays: expandTenantHolidays({ holidays: municipal, fromYear: 2026, toYear: 2026 }) });
    const rule = surcharge({ appliesToEve: true, appliesToBridge: true });
    const result = priceNights({ nights: nightsOf(['2026-07-08', '2026-07-09', '2026-07-10']), calendar, rule });
    expect(reasonsOf(result)).toEqual([NIGHT_PRICE_REASON.EVE, NIGHT_PRICE_REASON.HOLIDAY, NIGHT_PRICE_REASON.BRIDGE]);
    expect(result.lines[1]?.holidayName).toBe('Aniversário da cidade');
  });

  test('Carnaval is a holiday only when the company turned the optional ones on', () => {
    const off = priceNights({ nights: nightsOf(['2026-02-16']), calendar: createHolidayCalendar({ includeOptional: false }), rule: surcharge() });
    const on = priceNights({ nights: nightsOf(['2026-02-16']), calendar: createHolidayCalendar({ includeOptional: true }), rule: surcharge() });
    expect(reasonsOf(off)).toEqual([NIGHT_PRICE_REASON.BASE]);
    expect(reasonsOf(on)).toEqual([NIGHT_PRICE_REASON.HOLIDAY]);
  });

  test('a recurring holiday repeats every year and a one-off stays in its year', () => {
    const holidays = [{ date: '2026-07-09', name: 'Padroeiro', isRecurring: true }, { date: '2026-08-14', name: 'Evento único', isRecurring: false }];
    const in2028 = expandTenantHolidays({ holidays, fromYear: 2028, toYear: 2028 }).map((holiday) => holiday.date);
    expect(in2028).toContain('2028-07-09');
    expect(in2028).not.toContain('2028-08-14');
    expect(expandTenantHolidays({ holidays, fromYear: 2026, toYear: 2026 }).map((holiday) => holiday.date)).toEqual(expect.arrayContaining(['2026-07-09', '2026-08-14']));
  });

  test('a recurring 29 February is skipped in a common year instead of breaking the calendar', () => {
    const dates = expandTenantHolidays({ holidays: [{ date: '2024-02-29', name: 'Bissexto', isRecurring: true }], fromYear: 2027, toYear: 2027 }).map((holiday) => holiday.date);
    expect(dates).toEqual(['2028-02-29']);
  });
});

describe('occasionOf with the company calendar', () => {
  test('uses the friendly names, the municipal holidays and the optional setting', () => {
    const extraHolidays = expandTenantHolidays({ holidays: [{ date: '2026-07-09', name: 'Aniversário da cidade', isRecurring: false }], fromYear: 2026, toYear: 2026 });
    const withOptional = createHolidayCalendar({ includeOptional: true, extraHolidays });
    const withoutOptional = createHolidayCalendar({ extraHolidays });
    const nameOn = (calendar: typeof withOptional, isoDate: string) => occasionOf({ isoDate, calendar }).holiday;
    expect(nameOn(withOptional, '2026-01-01')).toBe('Ano-Novo');
    expect(nameOn(withOptional, '2026-09-07')).toBe('Independência');
    expect(nameOn(withOptional, '2026-02-16')).toBe('Carnaval');
    expect(nameOn(withOptional, '2026-04-21')).toBe('Tiradentes');
    expect(nameOn(withOptional, '2026-02-18')).toBeUndefined();
    expect(nameOn(withoutOptional, '2026-02-16')).toBeUndefined();
    expect(nameOn(withoutOptional, '2026-07-09')).toBe('Aniversário da cidade');
  });
});

describe('package pricing schema', () => {
  test('a pricing without the holiday rule parses exactly as before', () => {
    const parsed = pricingSchema.parse({ mode: 'weekday', weekdayPrices: [{ weekdays: [5, 6], priceCents: 90_000 }] });
    expect(parsed.holiday).toBeUndefined();
    expect('holiday' in parsed).toBe(false);
  });

  test('accepts a percent or a fixed-night rule and rejects out-of-range values', () => {
    expect(pricingSchema.parse({ holiday: { adjustment: { kind: 'percent', percent: 25 }, appliesToEve: true } }).holiday?.appliesToEve).toBe(true);
    expect(pricingSchema.parse({ holiday: { adjustment: { kind: 'night_cents', cents: 200_000 } } }).holiday?.adjustment).toEqual({ kind: 'night_cents', cents: 200_000 });
    expect(pricingSchema.safeParse({ holiday: { adjustment: { kind: 'percent', percent: 900 } } }).success).toBe(false);
    expect(pricingSchema.safeParse({ holiday: { adjustment: { kind: 'night_cents', cents: -1 } } }).success).toBe(false);
    expect(pricingSchema.safeParse({ holiday: { adjustment: { kind: 'night_cents', cents: 0 } } }).success).toBe(false);
  });

  test('a holiday percent below 0 is refused on write and 0 is accepted', () => {
    expect(pricingSchema.safeParse({ holiday: { adjustment: { kind: 'percent', percent: -1 } } }).success).toBe(false);
    expect(pricingSchema.safeParse({ holiday: { adjustment: { kind: 'percent', percent: -90 } } }).success).toBe(false);
    expect(pricingSchema.safeParse({ holiday: { adjustment: { kind: 'percent', percent: 0 } } }).success).toBe(true);
  });

  test('a stored negative percent reads as 0% and keeps the rest of the pricing', () => {
    const stored = { pricing: { mode: 'weekday', weekdayPrices: [{ weekdays: [5], priceCents: 90_000 }], holiday: { adjustment: { kind: 'percent', percent: -20 } } } };
    const details = readPackageDetails(stored);
    expect(details.pricing.holiday?.adjustment).toEqual({ kind: 'percent', percent: 0 });
    expect(details.pricing.weekdayPrices[0]?.priceCents).toBe(90_000);
  });
});
