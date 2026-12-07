// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// The one price of a stay, pure: base price of each night (package, season, profile, composition) then the holiday rule.
// Everything that shows or stores a stay price (quote, booking, bot, "testar uma data") goes through `priceStay`.
import type { HolidayCalendar } from '@adatechnology/holidays';

import { priceNights, type NightPriceLine } from './holidayPricing';
import { ValidationError } from '@/shared/errors/AppError';
import { chargedDays, estimatePrice, weekdayOfIso, withAdjustmentLine, type BookingKind, type PartyComposition, type PriceEstimate, type PriceLine } from './packageBookingRules';
import { PRICING_MODE, type HolidayPricing, type PackagePricing } from './packageDetails.types';
import type { BookingTranslate } from './bookingText';

// The longest stay (or event) priced: bounds the work of every caller, the quote route and the bot alike.
export const MAXIMUM_STAY_NIGHTS = 60;
export const STAY_TOO_LONG_MESSAGE = `A estadia pode ter no máximo ${MAXIMUM_STAY_NIGHTS} diárias`;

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
  // The package's catalog price: prices a single-price lodging whose length is fixed (not for a season's own pricing).
  readonly basePriceCents?: number | null | undefined;
  readonly party?: PartyComposition | undefined;
  readonly translate?: BookingTranslate | undefined;
  // Absent = no holiday is known and every night keeps its base price.
  readonly calendar?: Pick<HolidayCalendar, 'holidayOn' | 'bridgeDays'> | undefined;
};

const NO_HOLIDAYS: Pick<HolidayCalendar, 'holidayOn' | 'bridgeDays'> = { holidayOn: () => undefined, bridgeDays: () => [] };

// A stay price is for the whole stay: it is spread over the nights in whole cents, the first nights taking the leftover cents.
function spreadOverDays(params: { readonly days: readonly string[]; readonly totalCents: number }): number[] {
  if (params.days.length === 0) return [];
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
  // Counted before anything is built, so a far-away end date costs nothing.
  const spanDays = params.checkOut === null ? 0 : Math.round((Date.parse(params.checkOut) - Date.parse(params.checkIn)) / 86_400_000);
  if (spanDays > MAXIMUM_STAY_NIGHTS) throw new ValidationError(STAY_TOO_LONG_MESSAGE, { field: 'checkOut' });
  const estimate = estimatePrice({
    pricing: params.pricing, kind: params.kind, checkIn: params.checkIn, checkOut: params.checkOut, optionKey: params.optionKey,
    baseNights: params.baseNights, party: params.party, translate: params.translate,
    basePriceCents: params.isSeasonal ? null : params.basePriceCents,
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

// The shape the chat summary and the site draw: the party lines (with an adjustment line when holiday nights or pro rata move the total).
export function toPriceEstimate(pricing: StayPricing, translate?: BookingTranslate): PriceEstimate {
  const lines = pricing.partyLines.length > 0 ? withAdjustmentLine({ lines: pricing.partyLines, totalCents: pricing.subtotalCents, translate }) : undefined;
  return { totalCents: pricing.subtotalCents, optionKey: pricing.optionKey, optionLabel: pricing.optionLabel, extraCents: 0, ...(lines ? { lines } : {}) };
}
