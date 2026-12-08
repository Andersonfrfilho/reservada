// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Deposit, balance and deadlines of a priced stay, pure: the company's booking rules over a total and the check-in date.
import type { HolidayCalendar } from '@adatechnology/holidays';

import type { BookingRules } from './bookingRules.schema';
import { shiftIsoDate } from './packageBookingRules';
import { pixDiscountCents } from './pixDiscount';

export const PAYMENT_METHOD = { PIX: 'pix', CARD: 'card', BOLETO: 'boleto' } as const;
export const PAYMENT_METHODS = [PAYMENT_METHOD.PIX, PAYMENT_METHOD.CARD, PAYMENT_METHOD.BOLETO] as const;
export type PaymentMethod = (typeof PAYMENT_METHOD)[keyof typeof PAYMENT_METHOD];

export const QUOTE_CHANNEL = { SITE: 'site', BOT: 'bot', PANEL: 'panel' } as const;
export type QuoteChannel = (typeof QUOTE_CHANNEL)[keyof typeof QUOTE_CHANNEL];

const MILLISECONDS_PER_DAY = 86_400_000;
const MILLISECONDS_PER_MINUTE = 60_000;
const FULL_PERCENT = 100;
// Check-in within this many days: the dates are held for a short time only, whatever the channel.
export const SHORT_NOTICE_DAYS = 2;
export const SHORT_NOTICE_HOLD_MINUTES = 120;
// Otherwise the payment deadline never goes past noon of the day before the check-in (business time zone, UTC-3, no daylight saving).
const PAYMENT_CUTOFF_TIME = 'T12:00:00-03:00';

// Noon of the day before the check-in: the latest a hold may last.
export function paymentCutoffOf(checkIn: string): Date {
  return new Date(`${shiftIsoDate(checkIn, -1)}${PAYMENT_CUTOFF_TIME}`);
}

// When the dates of a hold stop being held: the channel's time, shorter near the check-in, never past the cutoff.
export function holdDeadlineOf(params: { readonly now: Date; readonly holdMinutes: number; readonly daysUntilCheckIn: number; readonly checkIn: string }): Date {
  if (params.daysUntilCheckIn <= SHORT_NOTICE_DAYS) {
    return new Date(params.now.getTime() + Math.min(params.holdMinutes, SHORT_NOTICE_HOLD_MINUTES) * MILLISECONDS_PER_MINUTE);
  }
  const channelDeadline = params.now.getTime() + params.holdMinutes * MILLISECONDS_PER_MINUTE;
  return new Date(Math.min(channelDeadline, paymentCutoffOf(params.checkIn).getTime()));
}

export type PaymentTerms = {
  readonly isPrepaidBookingEnabled: boolean;
  readonly depositPercent: number;
  // What is charged to hold the dates; the whole total when the balance date has already passed.
  readonly depositCents: number;
  readonly balanceCents: number;
  // Null when there is no balance to wait for.
  readonly balanceDueOn: string | null;
  readonly isFullPaymentDue: boolean;
  readonly paymentMethods: readonly PaymentMethod[];
  // The company's discount for paying the deposit (or the whole stay) by Pix: the percent and what it takes off `depositCents`. 0 when there is none.
  readonly pixDiscountPercent: number;
  readonly pixDiscountCents: number;
  // Null when the company does not take paid pre-reservations (nothing is held).
  readonly holdExpiresAt: string | null;
};

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / MILLISECONDS_PER_DAY);
}

// Pix always; card and boleto only with the check-in far enough (each with its own minimum days).
function paymentMethodsFor(params: { readonly daysUntilCheckIn: number; readonly rules: BookingRules }): PaymentMethod[] {
  const { daysUntilCheckIn, rules } = params;
  return [
    PAYMENT_METHOD.PIX,
    ...(daysUntilCheckIn >= rules.cardMinDaysBeforeCheckIn ? [PAYMENT_METHOD.CARD] : []),
    ...(daysUntilCheckIn >= rules.boletoMinDaysBeforeCheckIn ? [PAYMENT_METHOD.BOLETO] : []),
  ];
}

export function buildPaymentTerms(params: {
  readonly totalCents: number;
  readonly rules: BookingRules;
  // The package's own deposit percent, when it has one.
  readonly depositPercentOverride?: number | undefined;
  readonly checkIn: string;
  // Local date of the business ("today") and the instant of the quote.
  readonly today: string;
  readonly now: Date;
  readonly channel: QuoteChannel;
  // The company's calendar: the balance falls due N business days before the check-in (weekends and holidays skipped). Without it, calendar days.
  readonly calendar?: Pick<HolidayCalendar, 'addBusinessDays'> | undefined;
}): PaymentTerms {
  const { rules, totalCents } = params;
  if (!rules.isPrepaidBookingEnabled) {
    return { isPrepaidBookingEnabled: false, depositPercent: 0, depositCents: 0, balanceCents: totalCents, balanceDueOn: null, isFullPaymentDue: false, paymentMethods: [], pixDiscountPercent: 0, pixDiscountCents: 0, holdExpiresAt: null };
  }
  // Full plan: the whole total is charged when booking, whatever the company or the package set as deposit.
  const depositPercent = rules.paymentPlan === 'full' ? FULL_PERCENT : params.depositPercentOverride ?? rules.depositPercent;
  const balanceDueOn = params.calendar && rules.balanceDueDaysBeforeCheckIn > 0
    ? params.calendar.addBusinessDays({ date: params.checkIn, days: -rules.balanceDueDaysBeforeCheckIn })
    : shiftIsoDate(params.checkIn, -rules.balanceDueDaysBeforeCheckIn);
  // "The balance date has passed" only means something when there is a balance to wait for.
  const isFullPaymentDue = rules.paymentPlan !== 'full' && params.today >= balanceDueOn;
  const depositCents = isFullPaymentDue ? totalCents : Math.round((totalCents * depositPercent) / 100);
  const balanceCents = totalCents - depositCents;
  const daysUntilCheckIn = daysBetween(params.today, params.checkIn);
  const holdMinutes = rules.holdMinutesByChannel[params.channel === QUOTE_CHANNEL.BOT ? 'whatsapp' : params.channel];
  return {
    isPrepaidBookingEnabled: true, depositPercent, depositCents, balanceCents, balanceDueOn: balanceCents > 0 ? balanceDueOn : null, isFullPaymentDue,
    paymentMethods: paymentMethodsFor({ daysUntilCheckIn, rules }),
    pixDiscountPercent: rules.pixDiscountPercent, pixDiscountCents: pixDiscountCents({ amountCents: depositCents, percent: rules.pixDiscountPercent }),
    holdExpiresAt: holdDeadlineOf({ now: params.now, holdMinutes, daysUntilCheckIn, checkIn: params.checkIn }).toISOString(),
  };
}

// Brazil has no daylight saving time, and the product has one business time zone (`BUSINESS_TIME_ZONE`, UTC-3).
const END_OF_BUSINESS_DAY = 'T23:59:59-03:00';

// A boleto keeps the dates held until its due date plus the company's extra business days (spec 007 §4), to the end of that day.
// `calendar` is the company's, so its own holidays are not business days.
// With the check-in known, it never goes past the payment cutoff (noon of the day before the check-in).
export function boletoHoldExpiresAt(params: {
  readonly dueOn: string; readonly extraBusinessDays: number; readonly calendar: Pick<HolidayCalendar, 'addBusinessDays'>; readonly checkIn?: string | undefined;
}): string {
  const lastDay = params.extraBusinessDays === 0 ? params.dueOn : params.calendar.addBusinessDays({ date: params.dueOn, days: params.extraBusinessDays });
  const deadline = new Date(`${lastDay}${END_OF_BUSINESS_DAY}`).getTime();
  return new Date(params.checkIn ? Math.min(deadline, paymentCutoffOf(params.checkIn).getTime()) : deadline).toISOString();
}

// A boleto paid on its last day clears 1 to 3 business days later: it is only offered when that clearing still ends before the check-in day, so the dates are never
// given to a payment that cannot settle in time. `calendar` is the company's (its holidays are not business days).
export const BOLETO_CLEARING_BUSINESS_DAYS = 3;
const BUSINESS_UTC_OFFSET_MS = 3 * 60 * 60 * 1000;
// The business day (UTC-3) an instant falls on.
export function localDayOf(instant: string): string {
  return new Date(new Date(instant).getTime() - BUSINESS_UTC_OFFSET_MS).toISOString().slice(0, 10);
}
export function boletoClearsBeforeCheckIn(params: { readonly holdExpiresAt: string; readonly checkIn: string; readonly calendar: Pick<HolidayCalendar, 'addBusinessDays'> }): boolean {
  const lastPayDay = localDayOf(params.holdExpiresAt);
  const clearedOn = params.calendar.addBusinessDays({ date: lastPayDay, days: BOLETO_CLEARING_BUSINESS_DAYS });
  return clearedOn <= params.checkIn;
}
