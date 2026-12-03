// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { PartyComposition } from '@/shared/booking/packageBookingRules';
import type { StayTarget } from '@/shared/booking/stayRules';
import type { StayCalendar } from '@/shared/booking/stayRules.types';

// Same shape as `ChannelDayInventory` of `@adatechnology/scheduling-contracts` (channel manager port): one day of one unit.
export type ChannelDayPlan = {
  readonly date: string;
  readonly available: number;
  readonly closed: boolean;
  readonly priceCents: number | undefined;
  readonly minStay: number | undefined;
  readonly maxStay: number | undefined;
  readonly closedToArrival: boolean;
  readonly closedToDeparture: boolean;
};

// A stay the package sells for an arrival on `arrival`, as the site and the bot would quote it.
export type ChannelArrivalStay = {
  readonly arrival: string;
  readonly nights: number;
  readonly isFixedLength: boolean;
  readonly totalCents: number;
};

// The portals price night by night; a package priced by the stay may not add up the same for every arrival day.
export type ChannelPriceMismatch = {
  readonly arrival: string;
  readonly nights: number;
  readonly packageCents: number;
  readonly channelCents: number;
};

export type BuildChannelInventoryParams = {
  readonly target: StayTarget;
  readonly calendar: StayCalendar;
  // Inclusive first day and exclusive last day of the window sent to the channel manager.
  readonly fromDate: string;
  readonly untilDate: string;
  // Nights the unit is already taken (confirmed, awaiting payment, staff block or a portal booking).
  readonly occupiedNights: ReadonlySet<string>;
  // Price of the package itself when its pricing mode is "fixed" (the product price).
  readonly basePriceCents: number | null;
  // Which profile the portals sell (profile pricing); default: the first one.
  readonly priceOptionKey?: string | undefined;
  // The party the portals price (composition pricing); default: the composition's base adults.
  readonly party?: PartyComposition | undefined;
};

export type ChannelInventoryPlan = {
  readonly days: readonly ChannelDayPlan[];
  readonly stays: readonly ChannelArrivalStay[];
  readonly priceMismatches: readonly ChannelPriceMismatch[];
  // Arrival days the rules allow but no price could be computed for ("sob consulta"): closed to arrival on the portals.
  readonly unpricedArrivals: readonly string[];
};
