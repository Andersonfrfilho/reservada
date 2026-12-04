// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { BookingRules } from './bookingRules.schema';

const MILLISECONDS_PER_DAY = 86_400_000;

export type SecurityDepositRequirement = { readonly amountCents: number; readonly cancellationDeadlineDays: number };

function calendarDaysBetween(params: { readonly from: string; readonly to: string }): number {
  return Math.round((Date.parse(`${params.to}T00:00:00Z`) - Date.parse(`${params.from}T00:00:00Z`)) / MILLISECONDS_PER_DAY);
}

// Owner decision 2026-12-04: the deposit is owed by a reservation made already INSIDE the cancellation deadline (booked for a check-in fewer days away than the deadline),
// because the guest could pay by card, stay, and then contest the card payment. Pure: `today` is the company's local date.
export function securityDepositRequirementOf(params: { readonly rules: BookingRules; readonly checkIn: string; readonly today: string }): SecurityDepositRequirement | null {
  const { securityDeposit } = params.rules;
  if (securityDeposit.mode !== 'required' || securityDeposit.defaultAmountCents <= 0) return null;
  if (calendarDaysBetween({ from: params.today, to: params.checkIn }) >= securityDeposit.cancellationDeadlineDays) return null;
  return { amountCents: securityDeposit.defaultAmountCents, cancellationDeadlineDays: securityDeposit.cancellationDeadlineDays };
}
