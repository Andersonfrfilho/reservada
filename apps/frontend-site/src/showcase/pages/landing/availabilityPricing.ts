// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describeWeekdays, findBookingViolation, lowestPriceCents } from '../../../../../api/src/shared/booking/packageBookingRules';
import { EMPTY_STAY_CALENDAR, type StayCalendar } from '../../../../../api/src/shared/booking/stayRules.types';
import { t } from '../../../i18n/messages';
import { formatBrl } from '../../buildOffers';
import type { Offer } from '../../offer.types';
import { resolveOfferStay } from '../../stayCalendar';
import { diffInDays, toIso } from '../../stayDates';

const FRIDAY = 5;
const WEEKEND_PACKAGE_NIGHTS = 2;

export type StayPricing = {
  readonly caption: string;
  readonly value: string;
  readonly cents?: number;
  // Set when `cents` is the whole stay (not a "from" price): how many nights it covers.
  readonly nights?: number;
  readonly note: string;
  // `unavailable`: the package does not take these dates (closed, start day, season); the card still shows its price and sends
  // the visitor to the detail page to pick dates it does take.
  readonly action: 'book' | 'quote' | 'unavailable';
};

function listPriceOf(offer: Offer): number | null {
  return offer.details === undefined ? offer.priceCents ?? null : lowestPriceCents({ pricing: offer.details.pricing, basePriceCents: offer.priceCents ?? null });
}

// Catalog list price only (no live availability, no weekend surcharge, no total for the stay): the team confirms the final value.
// Package with its own rules (spec 006) and the company calendar: a start day they do not take is a quote (with the reason);
// otherwise "a partir de" its lowest price.
function priceByRules(params: { readonly offer: Offer; readonly checkIn: Date; readonly calendar: StayCalendar }): StayPricing | undefined {
  const details = params.offer.details;
  if (details === undefined) return undefined;
  const resolution = resolveOfferStay({ offer: params.offer, calendar: params.calendar, date: params.checkIn });
  if (resolution?.refusal !== undefined) {
    const startDayRefusal = findBookingViolation({ rules: resolution.rules, kind: params.offer.packageCategory ?? 'lodging', checkIn: toIso(params.checkIn), guests: 0, packageName: params.offer.title, translate: t });
    const isPlainStartDay = resolution.season === null && resolution.special === null && resolution.refusal === startDayRefusal;
    const note = isPlainStartDay ? t('landing.pricing.entryOnly', { weekdays: describeWeekdays(resolution.rules.startWeekdays, t) }) : resolution.refusal;
    const lowest = listPriceOf(params.offer);
    return lowest === null
      ? { caption: t('landing.pricing.forTheseDates'), value: t('landing.pricing.onRequest'), note, action: 'unavailable' }
      : { caption: t('landing.pricing.from'), value: formatBrl(lowest), cents: lowest, note, action: 'unavailable' };
  }
  const pricing = resolution?.pricing ?? details.pricing;
  if (pricing.mode === 'fixed') return undefined;
  const lowest = lowestPriceCents({ pricing, basePriceCents: params.offer.priceCents ?? null });
  return lowest === null ? undefined : { caption: t('landing.pricing.from'), value: formatBrl(lowest), cents: lowest, note: t('landing.pricing.finalConfirmed'), action: 'book' };
}

export function priceStay(params: { readonly offer: Offer; readonly checkIn: Date; readonly checkOut: Date; readonly calendar?: StayCalendar }): StayPricing {
  const { offer, checkIn, checkOut } = params;
  const calendar = params.calendar ?? EMPTY_STAY_CALENDAR;
  const byRules = priceByRules({ offer, checkIn, calendar });
  if (byRules !== undefined) return byRules;
  const baseNights = offer.details?.booking.nights ?? null;
  if (baseNights !== null && offer.priceCents !== undefined) {
    // A season can lengthen the fixed stay (arrive Wednesday, leave Sunday): the package price goes pro rata per night.
    const nights = resolveOfferStay({ offer, calendar, date: checkIn })?.rules.nights ?? baseNights;
    if (nights !== baseNights) return { caption: t('landing.pricing.stayOfNights', { nights }), value: formatBrl(Math.round((offer.priceCents * nights) / baseNights)), cents: Math.round((offer.priceCents * nights) / baseNights), nights, note: t('landing.pricing.finalConfirmed'), action: 'book' };
    return { caption: t('landing.pricing.package'), value: formatBrl(offer.priceCents), cents: offer.priceCents, nights: baseNights, note: offer.prices[0]?.note ?? '', action: 'book' };
  }
  const nights = diffInDays(checkIn, checkOut);
  const listPrice = offer.priceCents;
  if (offer.isPerNight && listPrice !== undefined) {
    return { caption: t('landing.pricing.nightlyFrom'), value: formatBrl(listPrice), cents: listPrice, note: t('landing.pricing.finalConfirmed'), action: 'book' };
  }
  const isWeekendPackage = checkIn.getDay() === FRIDAY && nights === WEEKEND_PACKAGE_NIGHTS;
  if (isWeekendPackage && listPrice !== undefined) {
    return { caption: t('landing.pricing.weekendPackage'), value: formatBrl(listPrice), cents: listPrice, nights: WEEKEND_PACKAGE_NIGHTS, note: offer.prices[0]?.note ?? '', action: 'book' };
  }
  const lowest = listPriceOf(offer);
  return lowest === null
    ? { caption: t('landing.pricing.forTheseDates'), value: t('landing.pricing.onRequest'), note: t('landing.pricing.soldAsWeekend'), action: 'quote' }
    : { caption: t('landing.pricing.from'), value: formatBrl(lowest), cents: lowest, note: t('landing.pricing.soldAsWeekend'), action: 'quote' };
}
