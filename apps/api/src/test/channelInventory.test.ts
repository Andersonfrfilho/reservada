// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { buildChannelInventory } from '@/modules/channels/channelInventory';
import type { BuildChannelInventoryParams } from '@/modules/channels/channelInventory.types';
import { EMPTY_PACKAGE_DETAILS } from '@/modules/catalog/packageDetails.schema';
import type { PackageDetails } from '@/shared/booking/packageDetails.types';
import type { StayTarget } from '@/shared/booking/stayRules';
import { EMPTY_STAY_CALENDAR, type BookingSeason, type StayCalendar } from '@/shared/booking/stayRules.types';

// Wednesday 2027-01-06 … Sunday 2027-01-10.
const WEDNESDAY = '2027-01-06';
const THURSDAY = '2027-01-07';
const FRIDAY = '2027-01-08';
const SATURDAY = '2027-01-09';
const SUNDAY = '2027-01-10';
const NEXT_MONDAY = '2027-01-11';

function packageDetails(baseNights: number | null): PackageDetails {
  return {
    ...EMPTY_PACKAGE_DETAILS,
    booking: { ...EMPTY_PACKAGE_DETAILS.booking, startWeekdays: [5], nights: baseNights },
    pricing: { mode: 'profile', weekdayPrices: [], profiles: [{ key: 'casal', label: 'Casal', priceCents: 450_000 }] },
  };
}

function targetWith(details: PackageDetails): StayTarget {
  return { packageId: '00000000-0000-4000-8000-000000000001', packageName: 'Chalé', kind: 'lodging', details };
}

const SUMMER: BookingSeason = {
  id: 'season', name: 'Temporada', startsOn: '2026-12-01', endsOn: '2027-02-28', packageIds: [], startWeekdays: [3, 4, 5], endWeekday: 0,
  nights: null, minNights: 2, pricing: null, notice: '', campaignLine: '', isActive: true,
};
const calendar: StayCalendar = { ...EMPTY_STAY_CALENDAR, seasons: [SUMMER] };

function build(overrides: Partial<BuildChannelInventoryParams> = {}) {
  return buildChannelInventory({
    target: targetWith(packageDetails(2)), calendar, fromDate: WEDNESDAY, untilDate: NEXT_MONDAY,
    occupiedNights: new Set(), basePriceCents: null, ...overrides,
  });
}

function day(plan: ReturnType<typeof build>, date: string) {
  const found = plan.days.find((entry) => entry.date === date);
  if (!found) throw new Error(`sem o dia ${date}`);
  return found;
}

describe('buildChannelInventory', () => {
  test('season Wednesday–Friday to Sunday: arrival days, fixed length and only Sunday departures', () => {
    const plan = build();
    expect(day(plan, WEDNESDAY)).toMatchObject({ closedToArrival: false, minStay: 4, maxStay: 4 });
    expect(day(plan, THURSDAY)).toMatchObject({ closedToArrival: false, minStay: 3, maxStay: 3 });
    expect(day(plan, FRIDAY)).toMatchObject({ closedToArrival: false, minStay: 2, maxStay: 2 });
    expect(day(plan, SATURDAY)).toMatchObject({ closedToArrival: true, minStay: undefined });
    expect(day(plan, SUNDAY)).toMatchObject({ closedToArrival: true, closedToDeparture: false });
    expect(day(plan, FRIDAY).closedToDeparture).toBe(true);
  });

  test('a price set for 2 nights spreads to R$ 2.250 a night and every arrival adds up', () => {
    const plan = build();
    for (const date of [WEDNESDAY, THURSDAY, FRIDAY, SATURDAY]) expect(day(plan, date).priceCents).toBe(225_000);
    expect(plan.stays.map((stay) => [stay.arrival, stay.totalCents])).toEqual([
      [WEDNESDAY, 900_000], [THURSDAY, 675_000], [FRIDAY, 450_000],
    ]);
    expect(plan.priceMismatches).toEqual([]);
  });

  test('an 18% portal markup grosses every stay up (R$ 2.250 a night becomes R$ 2.743,90) and the price check follows it', () => {
    const plan = build({ markupBasisPoints: 1800 });
    expect(day(plan, WEDNESDAY).priceCents).toBe(274_390);
    expect(plan.stays.map((stay) => [stay.arrival, stay.totalCents])).toEqual([[WEDNESDAY, 1_097_561], [THURSDAY, 823_171], [FRIDAY, 548_780]]);
    expect(plan.priceMismatches).toEqual([]);
  });

  test('a flat package price that does not scale with nights is reported per arrival', () => {
    const plan = build({ target: targetWith(packageDetails(null)) });
    expect(day(plan, FRIDAY).priceCents).toBe(225_000);
    expect(plan.priceMismatches.map((mismatch) => mismatch.arrival)).toEqual([WEDNESDAY, THURSDAY]);
    expect(plan.priceMismatches[0]).toMatchObject({ productCents: 450_000, nights: 4 });
  });

  test('occupied nights and closed dates leave no unit to sell', () => {
    const plan = build({
      occupiedNights: new Set([THURSDAY]),
      calendar: { ...calendar, blockedDates: [{ id: 'b', label: 'Reforma', startsOn: SATURDAY, endsOn: SATURDAY, mode: 'closed', packageIds: [], rule: null }] },
    });
    expect(day(plan, WEDNESDAY).available).toBe(1);
    expect(day(plan, THURSDAY).available).toBe(0);
    expect(day(plan, SATURDAY)).toMatchObject({ available: 0, closed: true });
    // The closed Saturday sits inside every stay of this week: no arrival is sold.
    expect(day(plan, FRIDAY).closedToArrival).toBe(true);
  });

  test('a fixed-price package without a length cannot be priced and stays closed to arrival', () => {
    const details: PackageDetails = { ...packageDetails(null), pricing: { mode: 'fixed', weekdayPrices: [], profiles: [] } };
    const plan = build({ target: targetWith(details), basePriceCents: 300_000 });
    expect(plan.unpricedArrivals).toEqual([WEDNESDAY, THURSDAY, FRIDAY]);
    expect(day(plan, FRIDAY).closedToArrival).toBe(true);
  });
});
