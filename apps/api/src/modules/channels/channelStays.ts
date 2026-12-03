// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Every stay the package sells, arrival day by arrival day, from the one stay resolver the site and the bot use.
import type { ArrivalStay } from '@adatechnology/channel-sync-module';

import { estimatePrice } from '@/shared/booking/packageBookingRules';
import { PRICING_MODE } from '@/shared/booking/packageDetails.types';
import { resolveStayPeriod, resolveStayRules } from '@/shared/booking/stayRules';
import type { StayResolution } from '@/shared/booking/stayRules.types';
import { addDaysToIso } from '@/shared/time/dates';
import { daysBetweenIso } from '@/shared/time/holidays';

import type { BuildChannelInventoryParams } from './channelInventory.types';

export type ArrivalOutcome =
  | { readonly kind: 'refused' }
  | { readonly kind: 'unpriced' }
  | { readonly kind: 'stay'; readonly stay: ArrivalStay };

type StayPricingParams = Pick<BuildChannelInventoryParams, 'target' | 'basePriceCents' | 'priceOptionKey' | 'party'> & {
  readonly resolution: StayResolution;
  readonly checkIn: string;
  readonly checkOut: string;
  readonly nights: number;
};

// The price the site would quote for this stay; a "fixed" package is the product price for the package length, pro rata.
function priceStay(params: StayPricingParams): number | undefined {
  const { pricing } = params.resolution;
  const baseNights = params.target.details.booking.nights;
  const party = params.party ?? (pricing.composition ? { adults: pricing.composition.baseAdults, children: 0, hasPet: false } : undefined);
  const estimate = estimatePrice({
    pricing, kind: 'lodging', checkIn: params.checkIn, checkOut: params.checkOut,
    optionKey: params.priceOptionKey ?? pricing.profiles[0]?.key ?? null, party, baseNights,
  });
  if (estimate) return estimate.totalCents;
  if (pricing.mode !== PRICING_MODE.FIXED || params.basePriceCents === null || baseNights === null || baseNights <= 0) return undefined;
  return Math.round((params.basePriceCents * params.nights) / baseNights);
}

// The shortest stay an arrival on `date` may book: the fixed length when the rules snap the departure, else the minimum.
export function resolveArrival(params: BuildChannelInventoryParams & { readonly date: string }): ArrivalOutcome {
  const { target, calendar, date } = params;
  const resolution = resolveStayRules({ target, date, calendar });
  if (resolution.refusal !== undefined) return { kind: 'refused' };
  const snapped = resolveStayPeriod({ target, calendar, checkIn: date, checkOut: null, resolution });
  if (snapped.violation !== undefined) return { kind: 'refused' };
  const isFixedLength = snapped.checkOut !== null;
  const nights = snapped.checkOut !== null ? daysBetweenIso({ from: date, to: snapped.checkOut }) : Math.max(resolution.minNights ?? 1, 1);
  const checkOut = snapped.checkOut ?? addDaysToIso({ isoDate: date, days: nights });
  if (!isFixedLength) {
    const period = resolveStayPeriod({ target, calendar, checkIn: date, checkOut, resolution });
    if (period.violation !== undefined) return { kind: 'refused' };
  }
  const totalCents = priceStay({ ...params, resolution, checkIn: date, checkOut, nights });
  if (totalCents === undefined) return { kind: 'unpriced' };
  return { kind: 'stay', stay: { arrival: date, nights, isFixedLength, totalCents } };
}
