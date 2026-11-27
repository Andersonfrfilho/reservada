// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { RescheduleState } from '../api/types';
import { formatBrl } from '../showcase/buildOffers';
import type { Offer } from '../showcase/offer.types';
import { diffInDays, formatDayMonth, parseIso, pluralize } from '../showcase/stayDates';

const FRIDAY = 5;
const WEEKEND_PACKAGE_NIGHTS = 2;

// Catalog list price only, as the booking flow shows it: per night x nights, or the weekend package; anything else the team prices.
export function estimateStayCents(params: { readonly offer: Offer | undefined; readonly checkIn: Date; readonly checkOut: Date }): number | undefined {
  const { offer, checkIn, checkOut } = params;
  const price = offer?.priceCents;
  if (offer === undefined || price === undefined) return undefined;
  const nights = diffInDays(checkIn, checkOut);
  if (nights <= 0) return undefined;
  if (offer.isPerNight) return price * nights;
  return checkIn.getDay() === FRIDAY && nights === WEEKEND_PACKAGE_NIGHTS ? price : undefined;
}

export type PriceDifference = { readonly label: string; readonly tone: 'more' | 'less' | 'same' | 'unknown' };

export function describePriceDifference(params: { readonly currentCents: number | undefined; readonly nextCents: number | undefined }): PriceDifference {
  const { currentCents, nextCents } = params;
  if (currentCents === undefined || nextCents === undefined) return { label: 'Valor final confirmado pela equipe', tone: 'unknown' };
  const difference = nextCents - currentCents;
  if (difference === 0) return { label: 'Mesmo valor de referência', tone: 'same' };
  return difference > 0 ? { label: `${formatBrl(difference)} a mais (valor de referência)`, tone: 'more' } : { label: `${formatBrl(-difference)} a menos (valor de referência)`, tone: 'less' };
}

export function describeUsage(state: RescheduleState): string {
  return `${state.changesUsed} de ${state.maximumChanges} ${state.maximumChanges === 1 ? 'troca usada' : 'trocas usadas'}`;
}

export function describeDeadline(state: RescheduleState): string {
  if (state.minimumDays === 0) return 'até o dia da entrada';
  return `até ${pluralize(state.minimumDays, 'dia', 'dias')} antes da entrada`;
}

// One short line for the card when the change is not available, naming the way out.
export function describeBlockedReason(state: RescheduleState): string {
  if (state.reason === 'limit') return state.maximumChanges === 0 ? 'Troca de data pela equipe: fale com a gente.' : 'Você já usou as trocas desta reserva. Fale com a equipe.';
  if (state.reason === 'too_late') {
    const lastDay = parseIso(state.lastChangeDate);
    return `O prazo para trocar terminou${lastDay === undefined ? '' : ` (era até ${formatDayMonth(lastDay)})`}. Fale com a equipe.`;
  }
  return 'Esta reserva não aceita troca de data por aqui. Fale com a equipe.';
}
