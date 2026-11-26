// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { formatBrl } from '../../buildOffers';
import type { Offer } from '../../offer.types';
import { diffInDays } from '../../stayDates';

const FRIDAY = 5;
const WEEKEND_PACKAGE_NIGHTS = 2;

export type StayPricing = {
  readonly caption: string;
  readonly value: string;
  readonly note: string;
  readonly action: 'book' | 'quote';
};

// Catalog list price only (no live availability, no weekend surcharge): the team confirms the final value.
export function priceStay(params: { readonly offer: Offer; readonly checkIn: Date; readonly checkOut: Date }): StayPricing {
  const { offer, checkIn, checkOut } = params;
  const nights = diffInDays(checkIn, checkOut);
  const listPrice = offer.priceCents;
  if (offer.isPerNight && listPrice !== undefined) {
    return { caption: nights === 1 ? '1 noite' : `${nights} noites`, value: formatBrl(listPrice * nights), note: 'preço de tabela · a equipe confirma', action: 'book' };
  }
  const isWeekendPackage = checkIn.getDay() === FRIDAY && nights === WEEKEND_PACKAGE_NIGHTS;
  if (isWeekendPackage && listPrice !== undefined) {
    return { caption: 'Pacote fim de semana', value: formatBrl(listPrice), note: offer.prices[0]?.note ?? '', action: 'book' };
  }
  return { caption: 'Para essas datas', value: 'Sob consulta', note: 'vendida como pacote de fim de semana', action: 'quote' };
}
