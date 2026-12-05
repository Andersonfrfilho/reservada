// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Deposit, balance and deadlines of a priced stay, pure: the company's booking rules over a total and the check-in date.
import type { HolidayCalendar } from '@adatechnology/holidays';

import type { BookingRules } from './bookingRules.schema';
import { shiftIsoDate } from './packageBookingRules';

export const PAYMENT_METHOD = { PIX: 'pix', CARD: 'card', BOLETO: 'boleto' } as const;
export const PAYMENT_METHODS = [PAYMENT_METHOD.PIX, PAYMENT_METHOD.CARD, PAYMENT_METHOD.BOLETO] as const;
export type PaymentMethod = (typeof PAYMENT_METHOD)[keyof typeof PAYMENT_METHOD];

export const QUOTE_CHANNEL = { SITE: 'site', BOT: 'bot', PANEL: 'panel' } as const;
export type QuoteChannel = (typeof QUOTE_CHANNEL)[keyof typeof QUOTE_CHANNEL];

const MILLISECONDS_PER_DAY = 86_400_000;
const MILLISECONDS_PER_MINUTE = 60_000;
const FULL_PERCENT = 100;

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
  // Null when the company does not take paid pre-reservations (nothing is held).
  readonly holdExpiresAt: string | null;
};

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / MILLISECONDS_PER_DAY);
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
    return { isPrepaidBookingEnabled: false, depositPercent: 0, depositCents: 0, balanceCents: totalCents, balanceDueOn: null, isFullPaymentDue: false, paymentMethods: [], holdExpiresAt: null };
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
    paymentMethods: daysUntilCheckIn >= rules.boletoMinDaysBeforeCheckIn ? [PAYMENT_METHOD.PIX, PAYMENT_METHOD.CARD, PAYMENT_METHOD.BOLETO] : [PAYMENT_METHOD.PIX, PAYMENT_METHOD.CARD],
    holdExpiresAt: new Date(params.now.getTime() + holdMinutes * MILLISECONDS_PER_MINUTE).toISOString(),
  };
}

// Brazil has no daylight saving time, and the product has one business time zone (`BUSINESS_TIME_ZONE`, UTC-3).
const END_OF_BUSINESS_DAY = 'T23:59:59-03:00';

// A boleto keeps the dates held until its due date plus the company's extra business days (spec 007 §4), to the end of that day.
// `calendar` is the company's, so its own holidays are not business days.
export function boletoHoldExpiresAt(params: {
  readonly dueOn: string; readonly extraBusinessDays: number; readonly calendar: Pick<HolidayCalendar, 'addBusinessDays'>;
}): string {
  const lastDay = params.extraBusinessDays === 0 ? params.dueOn : params.calendar.addBusinessDays({ date: params.dueOn, days: params.extraBusinessDays });
  return new Date(`${lastDay}${END_OF_BUSINESS_DAY}`).toISOString();
}
