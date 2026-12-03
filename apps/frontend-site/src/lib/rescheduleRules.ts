// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { RescheduleState } from '../api/types';
import { t } from '../i18n/messages';
import { formatBrl } from '../showcase/buildOffers';
import type { Offer } from '../showcase/offer.types';
import { diffInDays, formatDayMonth, parseIso } from '../showcase/stayDates';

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
  if (currentCents === undefined || nextCents === undefined) return { label: t('account.reschedule.unknownDifference'), tone: 'unknown' };
  const difference = nextCents - currentCents;
  if (difference === 0) return { label: t('account.reschedule.sameDifference'), tone: 'same' };
  return difference > 0 ? { label: t('account.reschedule.moreDifference', { amount: formatBrl(difference) }), tone: 'more' } : { label: t('account.reschedule.lessDifference', { amount: formatBrl(-difference) }), tone: 'less' };
}

export function describeUsage(state: RescheduleState): string {
  return t('account.reschedule.usage', { used: state.changesUsed, maximum: state.maximumChanges });
}

export function describeDeadline(state: RescheduleState): string {
  if (state.minimumDays === 0) return t('account.reschedule.deadlineSameDay');
  return t('account.reschedule.deadlineDays', { days: state.minimumDays });
}

// One short line for the card when the change is not available, naming the way out.
export function describeBlockedReason(state: RescheduleState): string {
  if (state.reason === 'limit') return state.maximumChanges === 0 ? t('account.reschedule.blockedNoChanges') : t('account.reschedule.blockedLimit');
  if (state.reason === 'price_fixed') return t('account.reschedule.blockedPriceFixed');
  if (state.reason === 'too_late') {
    const lastDay = parseIso(state.lastChangeDate);
    return lastDay === undefined ? t('account.reschedule.blockedTooLate') : t('account.reschedule.blockedTooLateWithDate', { date: formatDayMonth(lastDay) });
  }
  return t('account.reschedule.blockedNotAllowed');
}
