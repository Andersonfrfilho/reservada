// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export const RESERVATION_JOB_KIND = {
  EXPIRE_HOLD: 'expire_hold',
  CHARGE_BALANCE: 'charge_balance',
  REMIND_BALANCE: 'remind_balance',
  POST_SALE: 'post_sale',
  ISSUE_INVOICE: 'issue_invoice',
  CHANNEL_PUSH: 'channel_push',
} as const;
export type ReservationJobKind = (typeof RESERVATION_JOB_KIND)[keyof typeof RESERVATION_JOB_KIND];

export const RESERVATION_JOB_REFERENCE_TYPE = 'reservation';

// A reservation that reaches one of these no longer needs its timers; the handler of a job already running still re-reads the status.
export const JOB_CANCELLING_STATUSES: ReadonlySet<string> = new Set(['cancelled', 'refused', 'expired']);
