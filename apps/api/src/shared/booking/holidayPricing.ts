// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { HolidayCalendar } from '@adatechnology/holidays';

import { HOLIDAY_ADJUSTMENT_KIND, type HolidayPricing } from './packageDetails.types';
import { shiftIsoDate } from './packageBookingRules';

export const NIGHT_PRICE_REASON = { BASE: 'base', SEASON: 'season', HOLIDAY: 'holiday', EVE: 'eve', BRIDGE: 'bridge' } as const;
export type NightPriceReason = (typeof NIGHT_PRICE_REASON)[keyof typeof NIGHT_PRICE_REASON];

// `baseCents` is the night's price before any holiday rule; `isSeasonal` says it came from a season, not the package.
export type NightInput = { readonly date: string; readonly baseCents: number; readonly isSeasonal?: boolean | undefined };
export type NightPriceLine = { readonly date: string; readonly baseCents: number; readonly cents: number; readonly reason: NightPriceReason; readonly holidayName: string | null };
export type NightPricesResult = { readonly lines: readonly NightPriceLine[]; readonly totalCents: number };

type PriceNightsParams = {
  readonly nights: readonly NightInput[];
  // Must cover every year the nights touch plus the next one (eve of 1 January, bridge of 31 December): get it from
  // `HolidayCalendarProvider.calendarForRange` over the stay's span.
  readonly calendar: Pick<HolidayCalendar, 'holidayOn' | 'bridgeDays'>;
  // Absent = the package has no holiday rule and every night keeps its base price.
  readonly rule?: HolidayPricing | undefined;
};

function adjusted(params: { readonly baseCents: number; readonly rule: HolidayPricing }): number {
  const { adjustment } = params.rule;
  if (adjustment.kind === HOLIDAY_ADJUSTMENT_KIND.NIGHT_CENTS) return adjustment.cents;
  return Math.max(0, Math.round((params.baseCents * (100 + adjustment.percent)) / 100));
}

// Pure: per-night price with the reason. Precedence holiday > eve > bridge > season > base; money in integer cents.
export function priceNights(params: PriceNightsParams): NightPricesResult {
  const { calendar, rule } = params;
  const bridgeDatesByYear = new Map<number, ReadonlySet<string>>();
  const bridgesOf = (year: number): ReadonlySet<string> => {
    if (!bridgeDatesByYear.has(year)) bridgeDatesByYear.set(year, new Set(calendar.bridgeDays({ year }).map((bridge) => bridge.bridgeDate)));
    return bridgeDatesByYear.get(year) ?? new Set();
  };
  // The SDK files a bridge under its holiday's year, so Monday 31 December (bridge of Tuesday 1 January) is in the next year's list.
  const isBridgeDay = (date: string): boolean => {
    const year = Number(date.slice(0, 4));
    return bridgesOf(year).has(date) || bridgesOf(year + 1).has(date);
  };
  const lines = params.nights.map((night): NightPriceLine => {
    const plain = night.isSeasonal ? NIGHT_PRICE_REASON.SEASON : NIGHT_PRICE_REASON.BASE;
    const holiday = calendar.holidayOn({ date: night.date });
    const nextHoliday = rule?.appliesToEve ? calendar.holidayOn({ date: shiftIsoDate(night.date, 1) }) : undefined;
    const reason = !rule ? plain
      : holiday ? NIGHT_PRICE_REASON.HOLIDAY
        : nextHoliday ? NIGHT_PRICE_REASON.EVE
          : rule.appliesToBridge && isBridgeDay(night.date) ? NIGHT_PRICE_REASON.BRIDGE : plain;
    const isAdjusted = rule !== undefined && reason !== plain;
    return {
      date: night.date, baseCents: night.baseCents, reason,
      cents: isAdjusted ? adjusted({ baseCents: night.baseCents, rule }) : night.baseCents,
      holidayName: reason === NIGHT_PRICE_REASON.HOLIDAY ? holiday?.name ?? null : reason === NIGHT_PRICE_REASON.EVE ? nextHoliday?.name ?? null : null,
    };
  });
  return { lines, totalCents: lines.reduce((sum, line) => sum + line.cents, 0) };
}
