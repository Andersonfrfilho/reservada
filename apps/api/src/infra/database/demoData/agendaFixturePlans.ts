// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { addDaysToIso } from '@/shared/time/dates';

export type AgendaPlan = {
  readonly status: 'awaiting_payment' | 'confirmed';
  readonly channel: 'site' | 'whatsapp' | 'ota';
  readonly checkIn: string;
  readonly nights: number;
  readonly holdHours?: number;
  readonly portal?: string;
  // Fixed dates (holiday peaks) are placed first; every plan slides forward past the company's closed days and earlier stays.
  readonly isFixed?: boolean;
};

const CHRISTMAS = '12-24';
const NEW_YEAR_EVE = '12-30';

// The next 24/12 (this year's while it has not passed).
function nextChristmasEve(today: string): string {
  const year = Number(today.slice(0, 4));
  const thisYear = `${year}-${CHRISTMAS}`;
  return today <= thisYear ? thisYear : `${year + 1}-${CHRISTMAS}`;
}

/**
 * Everything the agenda can show, around `today` and the next Christmas/New Year: arrivals and departures today, holds with an
 * urgent, a same-day and a days-long deadline, portal bookings from two portals, Christmas with every unit taken (full) and the
 * New Year with all but one (high demand).
 */
export function buildAgendaPlans(params: { readonly today: string; readonly unitCount: number }): AgendaPlan[] {
  const day = (offset: number): string => addDaysToIso({ isoDate: params.today, days: offset });
  const christmasEve = nextChristmasEve(params.today);
  const newYearEve = `${christmasEve.slice(0, 4)}-${NEW_YEAR_EVE}`;
  const peakUnits = Array.from({ length: params.unitCount }, (_, index) => index);
  const christmas: AgendaPlan[] = peakUnits.map((index) => ({
    status: 'confirmed', channel: index % 3 === 2 ? 'ota' : 'site', portal: 'booking', checkIn: christmasEve, nights: 3, isFixed: true,
  }));
  const newYear: AgendaPlan[] = peakUnits.slice(0, Math.max(1, params.unitCount - 1)).map((index) => ({
    status: index === 0 ? 'awaiting_payment' : 'confirmed', channel: index % 2 === 0 ? 'whatsapp' : 'ota', portal: 'airbnb',
    checkIn: newYearEve, nights: 3, holdHours: 30, isFixed: true,
  }));
  return [
    ...christmas, ...newYear,
    { status: 'confirmed', channel: 'site', checkIn: day(-2), nights: 2 },
    { status: 'confirmed', channel: 'whatsapp', checkIn: day(0), nights: 3 },
    { status: 'awaiting_payment', channel: 'site', checkIn: day(1), nights: 2, holdHours: 0.5 },
    { status: 'confirmed', channel: 'ota', portal: 'booking', checkIn: day(3), nights: 3 },
    { status: 'confirmed', channel: 'site', checkIn: day(5), nights: 1 },
    { status: 'awaiting_payment', channel: 'whatsapp', checkIn: day(9), nights: 2, holdHours: 5 },
    { status: 'confirmed', channel: 'ota', portal: 'airbnb', checkIn: day(12), nights: 2 },
    { status: 'awaiting_payment', channel: 'site', checkIn: day(16), nights: 3, holdHours: 72 },
  ];
}

type Stay = { readonly checkIn: string; readonly checkOut: string };

// First check-in on or after `wanted` whose nights do not overlap any stay already placed on the unit.
export function firstFreeCheckIn(params: { readonly wanted: string; readonly nights: number; readonly taken: readonly Stay[] }): string {
  let checkIn = params.wanted;
  for (;;) {
    const checkOut = addDaysToIso({ isoDate: checkIn, days: params.nights });
    const clash = params.taken.find((stay) => stay.checkIn < checkOut && checkIn < stay.checkOut);
    if (!clash) return checkIn;
    checkIn = clash.checkOut;
  }
}
