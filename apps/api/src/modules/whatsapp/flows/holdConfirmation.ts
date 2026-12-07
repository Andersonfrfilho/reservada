// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { formatMoney } from '@/shared/text/formatters';
import { BUSINESS_TIME_ZONE, readLocalClock } from '@/shared/time/dates';

const MINUTES_PER_HOUR = 60;

// Numeric on purpose ("05/12 14:30"): the same variable fills the text in every language the robot speaks.
export function buildHoldTextVariables(params: { readonly expiresAt: string; readonly depositCents: number; readonly totalCents: number }): Record<string, string> {
  const clock = readLocalClock({ now: new Date(params.expiresAt), timezone: BUSINESS_TIME_ZONE });
  const [, month, day] = clock.date.split('-');
  const hours = String(Math.floor(clock.minutesOfDay / MINUTES_PER_HOUR)).padStart(2, '0');
  const minutes = String(clock.minutesOfDay % MINUTES_PER_HOUR).padStart(2, '0');
  return { holdDeadline: `${day}/${month} ${hours}:${minutes}`, depositAmount: formatMoney(params.depositCents), totalAmount: formatMoney(params.totalCents) };
}
