// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { HolidayCalendar } from '@adatechnology/holidays';

import type { PackageView } from '@/modules/catalog/packages.service';
import { describeWeekdays } from '@/shared/booking/packageBookingRules';
import { priceStay } from '@/shared/booking/stayPricing';
import { resolveStayPeriod, resolveStayRules } from '@/shared/booking/stayRules';
import type { StayCalendar } from '@/shared/booking/stayRules.types';
import { formatIsoDateBr } from '@/shared/time/dates';
import { daysBetweenIso, occasionOf } from '@/shared/time/holidays';

import { stayTargetOf } from './stayTarget';

export type StayTestResult = {
  readonly packageName: string;
  readonly date: string;
  readonly isArrivalAllowed: boolean;
  readonly refusal: string | null;
  readonly seasonName: string | null;
  readonly notice: string | null;
  readonly specialLabel: string | null;
  readonly startDays: string;
  readonly checkOut: string | null;
  readonly nights: number | null;
  readonly minNights: number | null;
  readonly estimatedPriceCents: number | null;
  readonly holiday: string | null;
};

// "Testar uma data": what the site and the bot will offer for an arrival on `date` in this package, from the same resolver.
export function testStayDate(params: { readonly item: PackageView; readonly calendar: StayCalendar; readonly date: string; readonly checkOut: string | null; readonly holidays: Pick<HolidayCalendar, 'holidayOn' | 'bridgeDays'> }): StayTestResult {
  const target = stayTargetOf(params.item);
  const resolution = resolveStayRules({ target, date: params.date, calendar: params.calendar });
  const period = resolveStayPeriod({ target, calendar: params.calendar, checkIn: params.date, checkOut: params.checkOut, resolution });
  const refusal = period.violation ?? null;
  const nights = target.kind === 'lodging' && period.checkOut !== null ? daysBetweenIso({ from: period.checkIn, to: period.checkOut }) : null;
  const estimate = refusal === null && (target.kind !== 'lodging' || period.checkOut !== null) ? priceStay({
    pricing: resolution.pricing, isSeasonal: resolution.pricing !== params.item.details.pricing, holidayRule: resolution.pricing.holiday ?? params.item.details.pricing.holiday,
    kind: target.kind, checkIn: period.checkIn, checkOut: period.checkOut,
    optionKey: resolution.pricing.profiles[0]?.key ?? null, baseNights: params.item.details.booking.nights, basePriceCents: params.item.priceCents, calendar: params.holidays,
  }) : undefined;
  return {
    packageName: params.item.name, date: params.date, isArrivalAllowed: resolution.refusal === undefined, refusal,
    seasonName: resolution.season?.name ?? null, notice: resolution.season?.notice || null, specialLabel: resolution.special?.label ?? null,
    startDays: describeWeekdays(resolution.rules.startWeekdays), checkOut: period.checkOut, nights, minNights: resolution.minNights,
    estimatedPriceCents: estimate?.subtotalCents ?? null, holiday: occasionOf({ isoDate: params.date, calendar: params.holidays }).holiday ?? null,
  };
}

// The bot's answer for that date, in the words it sends (the season notice is the owner's own text).
export function describeBotAnswer(result: StayTestResult): string {
  const notice = result.notice ? `\n\n${result.notice}` : '';
  if (result.refusal) return `${result.refusal}.${notice}`;
  const end = result.checkOut ? ` até ${formatIsoDateBr(result.checkOut)}` : '';
  const nights = result.nights ? ` (${result.nights} ${result.nights === 1 ? 'diária' : 'diárias'})` : '';
  return `Entrada em ${formatIsoDateBr(result.date)}${end}${nights}.${notice}`;
}
