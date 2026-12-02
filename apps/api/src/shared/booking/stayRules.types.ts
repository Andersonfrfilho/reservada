// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Company calendar rules over the package rules (seasons, staff days off, blocked dates): pure types shared by the API,
// the panel and the site (relative import, no runtime dependency).
import type { BookingRules, PackagePricing } from './packageDetails.types';

export const DAY_OFF_BLOCK = { ARRIVAL: 'arrival', DEPARTURE: 'departure', BOTH: 'both' } as const;
export type DayOffBlock = (typeof DAY_OFF_BLOCK)[keyof typeof DAY_OFF_BLOCK];
export const DAY_OFF_BLOCKS = [DAY_OFF_BLOCK.ARRIVAL, DAY_OFF_BLOCK.DEPARTURE, DAY_OFF_BLOCK.BOTH] as const;

export const BLOCKED_DATE_MODE = { CLOSED: 'closed', SPECIAL: 'special' } as const;
export type BlockedDateMode = (typeof BLOCKED_DATE_MODE)[keyof typeof BLOCKED_DATE_MODE];
export const BLOCKED_DATE_MODES = [BLOCKED_DATE_MODE.CLOSED, BLOCKED_DATE_MODE.SPECIAL] as const;

export const MAXIMUM_STAY_RULE_NAME = 80;
export const MAXIMUM_STAY_NOTICE = 500;
export const MAXIMUM_STAY_NIGHTS = 30;
export const MAXIMUM_CAMPAIGN_LINE = 120;

// The date rule of a season or of a special date. `endWeekday` (the stay always ends that weekday) and `nights` (fixed length)
// exclude each other; both null keep the package's own length. Empty `startWeekdays` = any arrival day.
export type StayRuleShape = {
  readonly startWeekdays: readonly number[];
  readonly endWeekday: number | null;
  readonly nights: number | null;
  readonly minNights: number | null;
};

export type BookingSeason = StayRuleShape & {
  readonly id: string;
  readonly name: string;
  // Inclusive; an arrival on a day inside the range follows the season (the stay may end after it).
  readonly startsOn: string;
  readonly endsOn: string;
  // Empty = every lodging package.
  readonly packageIds: readonly string[];
  readonly pricing: PackagePricing | null;
  readonly notice: string;
  readonly campaignLine: string;
  readonly isActive: boolean;
};

export type StaffDayOff = { readonly id: string; readonly label: string; readonly weekdays: readonly number[]; readonly blocks: DayOffBlock };

export type BlockedDate = {
  readonly id: string;
  readonly label: string;
  readonly startsOn: string;
  readonly endsOn: string;
  readonly mode: BlockedDateMode;
  // Empty = every package.
  readonly packageIds: readonly string[];
  // Only for `special`: the rule an arrival inside the range follows.
  readonly rule: StayRuleShape | null;
};

export type StayCalendar = {
  readonly seasons: readonly BookingSeason[];
  readonly daysOff: readonly StaffDayOff[];
  readonly blockedDates: readonly BlockedDate[];
};

export const EMPTY_STAY_CALENDAR: StayCalendar = { seasons: [], daysOff: [], blockedDates: [] };

// What an arrival on one date may be, for one package: the effective package rules (days and length already replaced), the
// minimum, the pricing, where the rule came from, and why the arrival is refused (Portuguese, shown as is).
export type StayResolution = {
  readonly rules: BookingRules;
  readonly minNights: number | null;
  readonly pricing: PackagePricing;
  readonly season: { readonly id: string; readonly name: string; readonly notice: string } | null;
  readonly special: { readonly id: string; readonly label: string } | null;
  readonly refusal: string | undefined;
};

export type StayPeriod = { readonly checkIn: string; readonly checkOut: string | null; readonly violation: string | undefined };
