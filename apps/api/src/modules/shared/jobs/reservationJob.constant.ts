// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export const RESERVATION_JOB_KIND = {
  EXPIRE_HOLD: 'expire_hold',
  CREATE_CHARGE: 'create_charge',
  CHARGE_BALANCE: 'charge_balance',
  REMIND_BALANCE: 'remind_balance',
  POST_SALE: 'post_sale',
  ISSUE_INVOICE: 'issue_invoice',
  // Asks the provider how a note is until it settles (authorized, error, cancelled); the webhook only brings it forward.
  SYNC_INVOICE: 'sync_invoice',
  CHANNEL_PUSH: 'channel_push',
  CANCEL_CHARGE: 'cancel_charge',
  // The security deposit's own charge (T3.5): not ended by the stay's payment, only by the reservation closing.
  CREATE_SECURITY_DEPOSIT_CHARGE: 'create_security_deposit_charge',
} as const;
export type ReservationJobKind = (typeof RESERVATION_JOB_KIND)[keyof typeof RESERVATION_JOB_KIND];

export const RESERVATION_JOB_REFERENCE_TYPE = 'reservation';

// Born together with the closing of the reservation, so closing it never cancels it: it is what takes the charge off the provider.
export const CLOSING_SURVIVOR_JOB_KINDS: readonly ReservationJobKind[] = [RESERVATION_JOB_KIND.CANCEL_CHARGE, RESERVATION_JOB_KIND.ISSUE_INVOICE, RESERVATION_JOB_KIND.SYNC_INVOICE];

// A reservation that reaches one of these no longer needs its timers; the handler of a job already running still re-reads the status.
export const JOB_CANCELLING_STATUSES: ReadonlySet<string> = new Set(['cancelled', 'refused', 'expired']);

// Timers measured from the check-in: the guest moving the dates moves them too. Post-sale milestones are not here: each one hangs on its own date.
export const CHECK_IN_DERIVED_JOB_KINDS: ReadonlySet<string> = new Set([RESERVATION_JOB_KIND.CHARGE_BALANCE, RESERVATION_JOB_KIND.REMIND_BALANCE]);
