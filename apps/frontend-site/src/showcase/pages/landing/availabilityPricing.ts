// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describeWeekdays, isStartAllowed, lowestPriceCents } from '../../../../../api/src/shared/booking/packageBookingRules';
import { EMPTY_STAY_CALENDAR, type StayCalendar } from '../../../../../api/src/shared/booking/stayRules.types';
import { formatBrl } from '../../buildOffers';
import type { Offer } from '../../offer.types';
import { resolveOfferStay } from '../../stayCalendar';
import { diffInDays, toIso } from '../../stayDates';

const FRIDAY = 5;
const WEEKEND_PACKAGE_NIGHTS = 2;

export type StayPricing = {
  readonly caption: string;
  readonly value: string;
  readonly note: string;
  readonly action: 'book' | 'quote';
};

// Catalog list price only (no live availability, no weekend surcharge, no total for the stay): the team confirms the final value.
// Package with its own rules (spec 006) and the company calendar: a start day they do not take is a quote (with the reason);
// otherwise "a partir de" its lowest price.
function priceByRules(params: { readonly offer: Offer; readonly checkIn: Date; readonly calendar: StayCalendar }): StayPricing | undefined {
  const details = params.offer.details;
  if (details === undefined) return undefined;
  const resolution = resolveOfferStay({ offer: params.offer, calendar: params.calendar, date: params.checkIn });
  if (resolution?.refusal !== undefined) {
    const isPlainStartDay = resolution.season === null && resolution.special === null && !isStartAllowed(resolution.rules, toIso(params.checkIn)) && resolution.refusal.includes('é só em');
    return { caption: 'Para essas datas', value: 'Sob consulta', note: isPlainStartDay ? `entrada só ${describeWeekdays(resolution.rules.startWeekdays)}` : resolution.refusal, action: 'quote' };
  }
  const pricing = resolution?.pricing ?? details.pricing;
  if (pricing.mode === 'fixed') return undefined;
  const lowest = lowestPriceCents({ pricing, basePriceCents: params.offer.priceCents ?? null });
  return lowest === null ? undefined : { caption: 'A partir de', value: formatBrl(lowest), note: 'valor final confirmado pela equipe', action: 'book' };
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
    if (nights !== baseNights) return { caption: `Estadia de ${nights} diárias`, value: formatBrl(Math.round((offer.priceCents * nights) / baseNights)), note: 'valor final confirmado pela equipe', action: 'book' };
    return { caption: 'Pacote', value: formatBrl(offer.priceCents), note: offer.prices[0]?.note ?? '', action: 'book' };
  }
  const nights = diffInDays(checkIn, checkOut);
  const listPrice = offer.priceCents;
  if (offer.isPerNight && listPrice !== undefined) {
    return { caption: 'Diária a partir de', value: formatBrl(listPrice), note: 'valor final confirmado pela equipe', action: 'book' };
  }
  const isWeekendPackage = checkIn.getDay() === FRIDAY && nights === WEEKEND_PACKAGE_NIGHTS;
  if (isWeekendPackage && listPrice !== undefined) {
    return { caption: 'Pacote fim de semana', value: formatBrl(listPrice), note: offer.prices[0]?.note ?? '', action: 'book' };
  }
  return { caption: 'Para essas datas', value: 'Sob consulta', note: 'vendida como pacote de fim de semana', action: 'quote' };
}
