// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Package rules → what a portal understands: per-night price, minimum and maximum stay, no arrival / no departure and
// closed days. The portals add nights up; a package priced by the stay is spread over its nights, and every arrival
// whose portal total drifts from the package price is reported, never hidden.
import { findBlockedDates } from '@/shared/booking/stayRules';
import { BLOCKED_DATE_MODE, DAY_OFF_BLOCK, MAXIMUM_STAY_NIGHTS } from '@/shared/booking/stayRules.types';
import { addDaysToIso } from '@/shared/time/dates';
import { weekdayOfIso } from '@/shared/booking/packageBookingRules';

import type {
  BuildChannelInventoryParams, ChannelArrivalStay, ChannelDayPlan, ChannelInventoryPlan, ChannelPriceMismatch,
} from './channelInventory.types';
import { resolveArrival } from './channelStays';

function listDates(params: { readonly from: string; readonly until: string }): string[] {
  const dates: string[] = [];
  for (let date = params.from; date < params.until; date = addDaysToIso({ isoDate: date, days: 1 })) dates.push(date);
  return dates;
}

function nightsOf(stay: ChannelArrivalStay): string[] {
  return Array.from({ length: stay.nights }, (_, index) => addDaysToIso({ isoDate: stay.arrival, days: index }));
}

// A night takes its price from the shortest stay that covers it (the weekend package over the long midweek one).
function nightlyPrices(stays: readonly ChannelArrivalStay[]): Map<string, number> {
  const chosen = new Map<string, ChannelArrivalStay>();
  for (const stay of stays) {
    for (const night of nightsOf(stay)) {
      const current = chosen.get(night);
      if (!current || stay.nights < current.nights) chosen.set(night, stay);
    }
  }
  return new Map([...chosen].map(([night, stay]) => [night, Math.round(stay.totalCents / stay.nights)]));
}

// Rounding the nightly price may move the total by a cent a night: only a larger drift is a real mismatch.
function findMismatches(params: { readonly stays: readonly ChannelArrivalStay[]; readonly prices: ReadonlyMap<string, number> }): ChannelPriceMismatch[] {
  return params.stays.flatMap((stay) => {
    const channelCents = nightsOf(stay).reduce((sum, night) => sum + (params.prices.get(night) ?? 0), 0);
    if (Math.abs(channelCents - stay.totalCents) <= stay.nights) return [];
    return [{ arrival: stay.arrival, nights: stay.nights, packageCents: stay.totalCents, channelCents }];
  });
}

// A day is a possible departure when a fixed stay ends on it or a flexible stay could already end by then.
function buildDepartureCheck(params: BuildChannelInventoryParams & { readonly stays: readonly ChannelArrivalStay[] }): (date: string) => boolean {
  const fixedEnds = new Set(params.stays.filter((stay) => stay.isFixedLength).map((stay) => addDaysToIso({ isoDate: stay.arrival, days: stay.nights })));
  const flexibleEnds = params.stays.filter((stay) => !stay.isFixedLength).map((stay) => addDaysToIso({ isoDate: stay.arrival, days: stay.nights })).sort();
  const earliestFlexibleEnd = flexibleEnds[0];
  return (date) => {
    const weekday = weekdayOfIso(date);
    const isDayOff = params.calendar.daysOff.some((dayOff) => dayOff.weekdays.includes(weekday) && dayOff.blocks !== DAY_OFF_BLOCK.ARRIVAL);
    if (isDayOff) return false;
    return fixedEnds.has(date) || (earliestFlexibleEnd !== undefined && date >= earliestFlexibleEnd);
  };
}

export function buildChannelInventory(params: BuildChannelInventoryParams): ChannelInventoryPlan {
  // Arrivals a little before and after the window decide the nights and departures at its edges.
  const arrivals = listDates({
    from: addDaysToIso({ isoDate: params.fromDate, days: -MAXIMUM_STAY_NIGHTS }),
    until: addDaysToIso({ isoDate: params.untilDate, days: MAXIMUM_STAY_NIGHTS }),
  });
  const outcomes = new Map(arrivals.map((date) => [date, resolveArrival({ ...params, date })]));
  const stays = [...outcomes.values()].flatMap((outcome) => (outcome.kind === 'stay' ? [outcome.stay] : []));
  const prices = nightlyPrices(stays);
  const canDepart = buildDepartureCheck({ ...params, stays });
  const windowDates = listDates({ from: params.fromDate, until: params.untilDate });
  const days = windowDates.map((date): ChannelDayPlan => {
    const closed = findBlockedDates({ calendar: params.calendar, target: params.target, date }).some((blocked) => blocked.mode === BLOCKED_DATE_MODE.CLOSED);
    const outcome = outcomes.get(date);
    const stay = outcome?.kind === 'stay' ? outcome.stay : undefined;
    return {
      date, closed,
      available: closed || params.occupiedNights.has(date) ? 0 : 1,
      priceCents: prices.get(date),
      minStay: stay?.nights,
      maxStay: stay?.isFixedLength ? stay.nights : undefined,
      closedToArrival: stay === undefined,
      closedToDeparture: !canDepart(date),
    };
  });
  const inWindow = (date: string): boolean => date >= params.fromDate && date < params.untilDate;
  const windowStays = stays.filter((stay) => inWindow(stay.arrival));
  return {
    days,
    stays: windowStays,
    priceMismatches: findMismatches({ stays: windowStays, prices }),
    unpricedArrivals: windowDates.filter((date) => outcomes.get(date)?.kind === 'unpriced'),
  };
}
