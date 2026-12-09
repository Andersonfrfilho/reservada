// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ArrivalStay, ChannelInventoryPlan as SdkInventoryPlan } from '@adatechnology/channel-sync-module';

import type { PartyComposition } from '@/shared/booking/packageBookingRules';
import type { StayTarget } from '@/shared/booking/stayRules';
import type { StayCalendar } from '@/shared/booking/stayRules.types';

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
  // Markup on the portals, in basis points: every stay's price is grossed up so the company nets the site price after the commission. Default 0.
  readonly markupBasisPoints?: number | undefined;
};

export type ChannelInventoryPlan = SdkInventoryPlan & {
  readonly stays: readonly ArrivalStay[];
  // Arrival days the rules allow but no price could be computed for ("sob consulta"): closed to arrival on the portals.
  readonly unpricedArrivals: readonly string[];
};
