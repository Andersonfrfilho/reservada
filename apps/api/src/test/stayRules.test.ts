// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { EMPTY_PACKAGE_DETAILS } from '@/modules/catalog/packageDetails.schema';
import { estimatePrice } from '@/shared/booking/packageBookingRules';
import type { PackageDetails } from '@/shared/booking/packageDetails.types';
import { describeStayShape, nightsUntilWeekday, resolveStayPeriod, resolveStayRules, type StayTarget } from '@/shared/booking/stayRules';
import { EMPTY_STAY_CALENDAR, type BookingSeason, type StayCalendar } from '@/shared/booking/stayRules.types';

const WEDNESDAY_IN = '2026-12-02';
const FRIDAY_IN = '2026-12-04';
const SUNDAY_IN = '2026-12-06';
const LAST_WEDNESDAY = '2027-02-24';
const SEASON_LAST_DAY = '2027-02-28';
const WEDNESDAY_OUT = '2026-11-25';
const WEDNESDAY_AFTER = '2027-03-03';

const WEEKEND: PackageDetails = {
  ...EMPTY_PACKAGE_DETAILS,
  booking: { ...EMPTY_PACKAGE_DETAILS.booking, startWeekdays: [5], nights: 2, checkInTime: '10:00', checkOutTime: '18:00' },
  pricing: { mode: 'profile', weekdayPrices: [], profiles: [{ key: 'casal', label: 'Casal', priceCents: 210_000 }] },
};
const target: StayTarget = { packageId: '00000000-0000-4000-8000-000000000001', packageName: 'Chalé', kind: 'lodging', details: WEEKEND };

const SUMMER: BookingSeason = {
  id: 'season', name: 'Temporada de verão', startsOn: '2026-12-01', endsOn: SEASON_LAST_DAY, packageIds: [], startWeekdays: [3, 4, 5], endWeekday: 0, nights: null,
  minNights: 2, pricing: null, notice: 'Chegue na quarta, quinta ou sexta.', campaignLine: '', isActive: true,
};
const withSummer: StayCalendar = { ...EMPTY_STAY_CALENDAR, seasons: [SUMMER] };

describe('resolveStayRules', () => {
  test('outside the season the package rule stands: Friday → Sunday, Wednesday refused', () => {
    expect(resolveStayRules({ target, date: WEDNESDAY_OUT, calendar: withSummer }).refusal).toContain('sexta');
    expect(resolveStayRules({ target, date: WEDNESDAY_AFTER, calendar: withSummer }).refusal).toContain('sexta');
    const friday = resolveStayPeriod({ target, calendar: withSummer, checkIn: '2026-11-27', checkOut: null });
    expect(friday).toEqual({ checkIn: '2026-11-27', checkOut: '2026-11-29', violation: undefined });
  });

  test('inside the season Wednesday, Thursday and Friday arrive and the stay always ends on Sunday', () => {
    const wednesday = resolveStayRules({ target, date: WEDNESDAY_IN, calendar: withSummer });
    expect(wednesday.refusal).toBeUndefined();
    expect(wednesday.season?.notice).toBe(SUMMER.notice);
    expect(wednesday.rules.nights).toBe(4);
    expect(resolveStayPeriod({ target, calendar: withSummer, checkIn: WEDNESDAY_IN, checkOut: '2026-12-04' }).checkOut).toBe(SUNDAY_IN);
    expect(resolveStayPeriod({ target, calendar: withSummer, checkIn: FRIDAY_IN, checkOut: null }).checkOut).toBe(SUNDAY_IN);
    expect(resolveStayRules({ target, date: '2026-12-05', calendar: withSummer }).refusal).toContain('quarta a sexta');
  });

  test('the season boundaries are inclusive and the stay may end after the last day', () => {
    expect(resolveStayPeriod({ target, calendar: withSummer, checkIn: LAST_WEDNESDAY, checkOut: null })).toMatchObject({ checkOut: SEASON_LAST_DAY, violation: undefined });
    expect(resolveStayRules({ target, date: '2026-12-01', calendar: withSummer }).season?.name).toBe(SUMMER.name);
    expect(resolveStayRules({ target, date: '2026-11-30', calendar: withSummer }).season).toBeNull();
  });

  test('a season scoped to other packages, or inactive, changes nothing', () => {
    const elsewhere: StayCalendar = { ...EMPTY_STAY_CALENDAR, seasons: [{ ...SUMMER, packageIds: ['00000000-0000-4000-8000-000000000999'] }] };
    expect(resolveStayRules({ target, date: WEDNESDAY_IN, calendar: elsewhere }).refusal).toBeDefined();
    const off: StayCalendar = { ...EMPTY_STAY_CALENDAR, seasons: [{ ...SUMMER, isActive: false }] };
    expect(resolveStayRules({ target, date: WEDNESDAY_IN, calendar: off }).refusal).toBeDefined();
    const event = resolveStayRules({ target: { ...target, kind: 'event', details: EMPTY_PACKAGE_DETAILS }, date: '2026-12-05', calendar: withSummer });
    expect(event.season).toBeNull();
  });

  test('the minimum is enforced: an end weekday too close refuses the arrival; a free length too short refuses the period', () => {
    const anyDay: StayCalendar = { ...EMPTY_STAY_CALENDAR, seasons: [{ ...SUMMER, startWeekdays: [], minNights: 2 }] };
    expect(resolveStayRules({ target, date: '2026-12-05', calendar: anyDay }).refusal).toContain('mínimo é de 2 diárias');
    const free: StayCalendar = { ...EMPTY_STAY_CALENDAR, seasons: [{ ...SUMMER, startWeekdays: [], endWeekday: null, minNights: 3 }] };
    const freeTarget = { ...target, details: { ...WEEKEND, booking: { ...WEEKEND.booking, startWeekdays: [], nights: null } } };
    expect(resolveStayPeriod({ target: freeTarget, calendar: free, checkIn: WEDNESDAY_IN, checkOut: FRIDAY_IN }).violation).toBe('O mínimo é de 3 diárias');
    expect(resolveStayPeriod({ target: freeTarget, calendar: free, checkIn: WEDNESDAY_IN, checkOut: '2026-12-05' }).violation).toBeUndefined();
  });

  test('a staff day off blocks the arrival or the departure that weekday', () => {
    const noFridayArrival: StayCalendar = { ...withSummer, daysOff: [{ id: 'd', label: 'Folga', weekdays: [5], blocks: 'arrival' }] };
    expect(resolveStayRules({ target, date: FRIDAY_IN, calendar: noFridayArrival }).refusal).toBe('Não fazemos entradas às sextas (Folga)');
    expect(resolveStayRules({ target, date: WEDNESDAY_IN, calendar: noFridayArrival }).refusal).toBeUndefined();
    const noSundayDeparture: StayCalendar = { ...withSummer, daysOff: [{ id: 'd', label: '', weekdays: [0], blocks: 'departure' }] };
    expect(resolveStayPeriod({ target, calendar: noSundayDeparture, checkIn: WEDNESDAY_IN, checkOut: null }).violation).toBe('Não fazemos saídas aos domingos');
  });

  test('a blocked date wins: closed refuses arrival and any stay crossing it; a special rule replaces the season', () => {
    const closed: StayCalendar = { ...withSummer, blockedDates: [{ id: 'b', label: 'Reforma', startsOn: '2026-12-05', endsOn: '2026-12-05', mode: 'closed', packageIds: [], rule: null }] };
    expect(resolveStayRules({ target, date: '2026-12-05', calendar: closed }).refusal).toBe('Reforma: fechado em 05/12');
    expect(resolveStayPeriod({ target, calendar: closed, checkIn: WEDNESDAY_IN, checkOut: null }).violation).toBe('Reforma: fechado em 05/12');
    const special: StayCalendar = {
      ...withSummer,
      blockedDates: [{ id: 's', label: 'Réveillon', startsOn: '2026-12-29', endsOn: '2026-12-31', mode: 'special', packageIds: [], rule: { startWeekdays: [], endWeekday: null, nights: 4, minNights: null } }],
    };
    const newYear = resolveStayRules({ target, date: '2026-12-29', calendar: special });
    expect(newYear).toMatchObject({ refusal: undefined, season: null, special: { label: 'Réveillon' } });
    expect(resolveStayPeriod({ target, calendar: special, checkIn: '2026-12-29', checkOut: null }).checkOut).toBe('2027-01-02');
  });

  test('helpers', () => {
    expect(nightsUntilWeekday({ checkIn: FRIDAY_IN, endWeekday: 0 })).toBe(2);
    expect(nightsUntilWeekday({ checkIn: SUNDAY_IN, endWeekday: 0 })).toBe(7);
    expect(describeStayShape(SUMMER)).toBe('entrada quarta a sexta, saída sempre no domingo, mínimo de 2 diárias');
  });
});

describe('estimate for the longer season stays', () => {
  test('a weekday price sums every night; a missing band gives no estimate', () => {
    const pricing = { mode: 'weekday' as const, profiles: [], weekdayPrices: [{ weekdays: [3, 4], priceCents: 30_000, label: '' }, { weekdays: [5, 6], priceCents: 50_000, label: '' }] };
    expect(estimatePrice({ pricing, kind: 'lodging', checkIn: WEDNESDAY_IN, checkOut: SUNDAY_IN })?.totalCents).toBe(160_000);
    expect(estimatePrice({ pricing: { ...pricing, weekdayPrices: pricing.weekdayPrices.slice(1) }, kind: 'lodging', checkIn: WEDNESDAY_IN, checkOut: SUNDAY_IN })).toBeUndefined();
  });

  test('a profile price is for the package length: four nights of a two-night package cost twice as much', () => {
    expect(estimatePrice({ pricing: WEEKEND.pricing, kind: 'lodging', checkIn: WEDNESDAY_IN, checkOut: SUNDAY_IN, optionKey: 'casal', baseNights: 2 })?.totalCents).toBe(420_000);
    expect(estimatePrice({ pricing: WEEKEND.pricing, kind: 'lodging', checkIn: FRIDAY_IN, checkOut: SUNDAY_IN, optionKey: 'casal', baseNights: 2 })?.totalCents).toBe(210_000);
    expect(estimatePrice({ pricing: WEEKEND.pricing, kind: 'lodging', checkIn: WEDNESDAY_IN, checkOut: SUNDAY_IN, optionKey: 'casal' })?.totalCents).toBe(210_000);
  });
});
