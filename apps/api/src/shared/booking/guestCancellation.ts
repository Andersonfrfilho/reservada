// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Pure rules of a guest cancelling a PAID reservation (owner decision 2026-12-07): the deadline, the refund the bands suggest and the yearly limit.
// Everything the company can change comes in as a parameter; nothing here reads the clock or the database.

export type CancellationBand = { readonly minDaysBeforeCheckIn: number; readonly refundPercent: number };

const MILLISECONDS_PER_DAY = 86_400_000;

// Whole calendar days from `today` to the check-in (both `YYYY-MM-DD`, the company's own days); negative once the check-in has passed.
export function daysUntilCheckIn(params: { readonly checkIn: string; readonly today: string }): number {
  const toUtc = (day: string) => Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)));
  return Math.round((toUtc(params.checkIn) - toUtc(params.today)) / MILLISECONDS_PER_DAY);
}

// The percentage the first band that fits the notice gives back (bands go from the longest notice to the shortest); no band fits = nothing is given back.
export function refundPercentFor(params: { readonly bands: readonly CancellationBand[]; readonly daysBefore: number }): number {
  const ordered = [...params.bands].sort((a, b) => b.minDaysBeforeCheckIn - a.minDaysBeforeCheckIn);
  return ordered.find((band) => params.daysBefore >= band.minDaysBeforeCheckIn)?.refundPercent ?? 0;
}

export type RefundSuggestion = { readonly daysBefore: number; readonly percent: number; readonly refundCents: number; readonly retainedCents: number };

// What to give back of `paidCents` (the stay money actually received, net of what was already returned). Rounds down: the guest never gets more than the band says.
export function suggestRefund(params: { readonly bands: readonly CancellationBand[]; readonly paidCents: number; readonly checkIn: string; readonly today: string }): RefundSuggestion {
  const daysBefore = daysUntilCheckIn({ checkIn: params.checkIn, today: params.today });
  const percent = refundPercentFor({ bands: params.bands, daysBefore });
  const paid = Math.max(0, Math.trunc(params.paidCents));
  const refundCents = Math.floor((paid * percent) / 100);
  return { daysBefore, percent, refundCents, retainedCents: paid - refundCents };
}

export type CancelWindow = { readonly isOpen: boolean; readonly daysBefore: number; readonly lastDay: string };

// The guest may ask until `minDays` before the check-in (inclusive): with 7, a check-in on the 20th can be cancelled up to the 13th.
export function cancelWindow(params: { readonly checkIn: string; readonly today: string; readonly minDays: number }): CancelWindow {
  const daysBefore = daysUntilCheckIn({ checkIn: params.checkIn, today: params.today });
  const last = new Date(Date.UTC(Number(params.checkIn.slice(0, 4)), Number(params.checkIn.slice(5, 7)) - 1, Number(params.checkIn.slice(8, 10)) - params.minDays));
  return { isOpen: daysBefore >= params.minDays, daysBefore, lastDay: last.toISOString().slice(0, 10) };
}

// A guest who already cancelled `limit` paid reservations this year may not book again until the team releases them (limit 0 = never blocked).
export function isBlockedByCancellations(params: { readonly cancelledThisYear: number; readonly limit: number }): boolean {
  return params.limit > 0 && params.cancelledThisYear >= params.limit;
}

// The first day of the calendar year of `today`, the start of the count.
export function yearStartOf(today: string): string {
  return `${today.slice(0, 4)}-01-01`;
}
