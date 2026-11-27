// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describeWeekdays, isStartAllowed, lowestPriceCents } from '../../../../../api/src/shared/booking/packageBookingRules';
import { formatBrl } from '../../buildOffers';
import type { Offer } from '../../offer.types';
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
// Package with its own rules (spec 006): a start day it does not take is a quote; otherwise "a partir de" its lowest price.
function priceByRules(params: { readonly offer: Offer; readonly checkIn: Date }): StayPricing | undefined {
  const details = params.offer.details;
  if (details === undefined) return undefined;
  if (!isStartAllowed(details.booking, toIso(params.checkIn))) {
    return { caption: 'Para essas datas', value: 'Sob consulta', note: `entrada só ${describeWeekdays(details.booking.startWeekdays)}`, action: 'quote' };
  }
  if (details.pricing.mode === 'fixed') return undefined;
  const lowest = lowestPriceCents({ pricing: details.pricing, basePriceCents: params.offer.priceCents ?? null });
  return lowest === null ? undefined : { caption: 'A partir de', value: formatBrl(lowest), note: 'valor final confirmado pela equipe', action: 'book' };
}

export function priceStay(params: { readonly offer: Offer; readonly checkIn: Date; readonly checkOut: Date }): StayPricing {
  const { offer, checkIn, checkOut } = params;
  const byRules = priceByRules({ offer, checkIn });
  if (byRules !== undefined) return byRules;
  if (offer.details !== undefined && offer.details.booking.nights !== null && offer.priceCents !== undefined) {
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
