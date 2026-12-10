// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// The product side of the portals: which stays each package sells and for how much (the one stay resolver the site and the
// bot use). Turning those stays into nightly prices and restrictions is the SDK's `channel-sync-module`.
import { buildChannelInventory as buildSdkInventory } from '@adatechnology/channel-sync-module';

import { weekdayOfIso } from '@/shared/booking/packageBookingRules';
import { findBlockedDates } from '@/shared/booking/stayRules';
import { BLOCKED_DATE_MODE, DAY_OFF_BLOCK, MAXIMUM_STAY_NIGHTS } from '@/shared/booking/stayRules.types';
import { addDaysToIso } from '@/shared/time/dates';

import type { BuildChannelInventoryParams, ChannelInventoryPlan } from './channelInventory.types';
import { applyPortalMarkup } from './channelPricing';
import { resolveArrival } from './channelStays';

function listDates(params: { readonly from: string; readonly until: string }): string[] {
  const dates: string[] = [];
  for (let date = params.from; date < params.until; date = addDaysToIso({ isoDate: date, days: 1 })) dates.push(date);
  return dates;
}

export function buildChannelInventory(params: BuildChannelInventoryParams): ChannelInventoryPlan {
  // Arrivals a little before and after the window decide the nights and departures at its edges.
  const arrivals = listDates({
    from: addDaysToIso({ isoDate: params.fromDate, days: -MAXIMUM_STAY_NIGHTS }),
    until: addDaysToIso({ isoDate: params.untilDate, days: MAXIMUM_STAY_NIGHTS }),
  });
  const outcomes = new Map(arrivals.map((date) => [date, resolveArrival({ ...params, date })]));
  // The markup goes in before the SDK sees the stays, so the nightly price it sends and the mismatch it checks are both the portal price.
  const markupBasisPoints = params.markupBasisPoints ?? 0;
  const stays = [...outcomes.values()].flatMap((outcome) => (outcome.kind === 'stay' ? [{ ...outcome.stay, totalCents: applyPortalMarkup({ priceCents: outcome.stay.totalCents, markupBasisPoints }) }] : []));
  const windowDates = listDates({ from: params.fromDate, until: params.untilDate });
  const closedDates = new Set(windowDates.filter((date) => findBlockedDates({ calendar: params.calendar, target: params.target, date })
    .some((blocked) => blocked.mode === BLOCKED_DATE_MODE.CLOSED)));
  const noDepartureDates = new Set(windowDates.filter((date) => params.calendar.daysOff
    .some((dayOff) => dayOff.weekdays.includes(weekdayOfIso(date)) && dayOff.blocks !== DAY_OFF_BLOCK.ARRIVAL)));
  const plan = buildSdkInventory({
    fromDate: params.fromDate, untilDate: params.untilDate, stays, closedDates, noDepartureDates,
    occupiedUnits: new Map([...params.occupiedNights].map((night) => [night, 1])),
  });
  return {
    ...plan,
    stays: stays.filter((stay) => stay.arrival >= params.fromDate && stay.arrival < params.untilDate),
    unpricedArrivals: windowDates.filter((date) => outcomes.get(date)?.kind === 'unpriced'),
  };
}
