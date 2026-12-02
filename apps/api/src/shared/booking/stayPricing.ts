// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// The one price of a stay, pure: base price of each night (package, season, profile, composition) then the holiday rule.
// Everything that shows or stores a stay price (quote, booking, bot, "testar uma data") goes through `priceStay`.
import type { HolidayCalendar } from '@adatechnology/holidays';

import { priceNights, type NightPriceLine } from './holidayPricing';
import { chargedDays, estimatePrice, weekdayOfIso, type BookingKind, type PartyComposition, type PriceEstimate, type PriceLine } from './packageBookingRules';
import { PRICING_MODE, type HolidayPricing, type PackagePricing } from './packageDetails.types';
import type { BookingTranslate } from './bookingText';

export type StayPricing = {
  readonly nights: readonly NightPriceLine[];
  readonly subtotalCents: number;
  readonly optionKey: string | null;
  readonly optionLabel: string | null;
  // Itemized price of who comes, when the package prices by composition (empty otherwise).
  readonly partyLines: readonly PriceLine[];
};

export type PriceStayParams = {
  // The pricing in force on the arrival date (a season's own, or the package's).
  readonly pricing: PackagePricing;
  readonly isSeasonal: boolean;
  readonly holidayRule?: HolidayPricing | undefined;
  readonly kind: BookingKind;
  readonly checkIn: string;
  readonly checkOut: string | null;
  readonly optionKey?: string | null | undefined;
  readonly baseNights?: number | null | undefined;
  readonly party?: PartyComposition | undefined;
  readonly translate?: BookingTranslate | undefined;
  // Absent = no holiday is known and every night keeps its base price.
  readonly calendar?: Pick<HolidayCalendar, 'holidayOn' | 'bridgeDays'> | undefined;
};

const NO_HOLIDAYS: Pick<HolidayCalendar, 'holidayOn' | 'bridgeDays'> = { holidayOn: () => undefined, bridgeDays: () => [] };

// A stay price is for the whole stay: it is spread over the nights in whole cents, the first nights taking the leftover cents.
function spreadOverDays(params: { readonly days: readonly string[]; readonly totalCents: number }): number[] {
  const share = Math.floor(params.totalCents / params.days.length);
  const leftover = params.totalCents - share * params.days.length;
  return params.days.map((_, index) => share + (index < leftover ? 1 : 0));
}

function baseCentsOfDays(params: { readonly pricing: PackagePricing; readonly days: readonly string[]; readonly totalCents: number }): number[] {
  const { pricing } = params;
  const isPerDay = pricing.composition === undefined && pricing.mode === PRICING_MODE.WEEKDAY;
  if (!isPerDay) return spreadOverDays(params);
  return params.days.map((day) => pricing.weekdayPrices.find((band) => band.weekdays.includes(weekdayOfIso(day)))?.priceCents ?? 0);
}

// Undefined = the package has no price for this request ("a partir de" / on request).
export function priceStay(params: PriceStayParams): StayPricing | undefined {
  const estimate = estimatePrice({
    pricing: params.pricing, kind: params.kind, checkIn: params.checkIn, checkOut: params.checkOut, optionKey: params.optionKey,
    baseNights: params.baseNights, party: params.party, translate: params.translate,
  });
  if (!estimate) return undefined;
  const days = chargedDays(params);
  const baseCents = baseCentsOfDays({ pricing: params.pricing, days, totalCents: estimate.totalCents });
  const priced = priceNights({
    nights: days.map((date, index) => ({ date, baseCents: baseCents[index] ?? 0, isSeasonal: params.isSeasonal })),
    calendar: params.calendar ?? NO_HOLIDAYS,
    // The holiday rule is about nights of a stay; an event's day keeps its price.
    rule: params.kind === 'lodging' ? params.holidayRule : undefined,
  });
  return { nights: priced.lines, subtotalCents: priced.totalCents, optionKey: estimate.optionKey, optionLabel: estimate.optionLabel, partyLines: estimate.lines ?? [] };
}

// The shape the chat summary and the site draw: the itemized party lines are kept only while they still add up to the total (a holiday night changes the total, not the lines).
export function toPriceEstimate(pricing: StayPricing): PriceEstimate {
  const isItemized = pricing.partyLines.length > 0 && pricing.partyLines.reduce((sum, line) => sum + line.cents, 0) === pricing.subtotalCents;
  return { totalCents: pricing.subtotalCents, optionKey: pricing.optionKey, optionLabel: pricing.optionLabel, extraCents: 0, ...(isItemized ? { lines: pricing.partyLines } : {}) };
}
