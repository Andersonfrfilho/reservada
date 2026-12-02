// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Deposit, balance and deadlines of a priced stay, pure: the company's booking rules over a total and the check-in date.
import type { BookingRules } from './bookingRules.schema';
import { shiftIsoDate } from './packageBookingRules';

export const PAYMENT_METHOD = { PIX: 'pix', CARD: 'card', BOLETO: 'boleto' } as const;
export type PaymentMethod = (typeof PAYMENT_METHOD)[keyof typeof PAYMENT_METHOD];

export const QUOTE_CHANNEL = { SITE: 'site', BOT: 'bot', PANEL: 'panel' } as const;
export type QuoteChannel = (typeof QUOTE_CHANNEL)[keyof typeof QUOTE_CHANNEL];

const MILLISECONDS_PER_DAY = 86_400_000;
const MILLISECONDS_PER_MINUTE = 60_000;

export type PaymentTerms = {
  readonly depositPercent: number;
  // What is charged to hold the dates; the whole total when the balance date has already passed.
  readonly depositCents: number;
  readonly balanceCents: number;
  // Null when there is no balance to wait for.
  readonly balanceDueOn: string | null;
  readonly isFullPaymentDue: boolean;
  readonly paymentMethods: readonly PaymentMethod[];
  readonly holdExpiresAt: string;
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
}): PaymentTerms {
  const { rules, totalCents } = params;
  const depositPercent = params.depositPercentOverride ?? rules.depositPercent;
  const balanceDueOn = shiftIsoDate(params.checkIn, -rules.balanceDueDaysBeforeCheckIn);
  const isFullPaymentDue = params.today >= balanceDueOn;
  const depositCents = isFullPaymentDue ? totalCents : Math.round((totalCents * depositPercent) / 100);
  const balanceCents = totalCents - depositCents;
  const daysUntilCheckIn = daysBetween(params.today, params.checkIn);
  const holdMinutes = rules.holdMinutesByChannel[params.channel === QUOTE_CHANNEL.BOT ? 'whatsapp' : params.channel];
  return {
    depositPercent, depositCents, balanceCents, balanceDueOn: balanceCents > 0 ? balanceDueOn : null, isFullPaymentDue,
    paymentMethods: daysUntilCheckIn >= rules.boletoMinDaysBeforeCheckIn ? [PAYMENT_METHOD.PIX, PAYMENT_METHOD.CARD, PAYMENT_METHOD.BOLETO] : [PAYMENT_METHOD.PIX, PAYMENT_METHOD.CARD],
    holdExpiresAt: new Date(params.now.getTime() + holdMinutes * MILLISECONDS_PER_MINUTE).toISOString(),
  };
}
