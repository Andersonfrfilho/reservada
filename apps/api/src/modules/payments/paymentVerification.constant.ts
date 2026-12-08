// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// What Asaas calls a payment that really is the company's money: received, or confirmed (card), or received in cash. Anything else (pending, overdue, refunded) is not.
export const ASAAS_PAID_STATUSES: ReadonlySet<string> = new Set(['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH']);

export const PAYMENT_LINK_CHARGE_PREFIX = 'link:';
export const EXTERNAL_REFERENCE_SEPARATOR = '#';
export const PAYMENT_LOOKUP_TIMEOUT_MS = 15_000;
export const HTTP_NOT_FOUND = 404;

// Asaas statuses that say the money was given back or disputed (the rest of the family stays "paid" until the refund ends).
export const ASAAS_REFUNDED_STATUSES: ReadonlySet<string> = new Set(['REFUNDED']);
export const ASAAS_CHARGEBACK_STATUSES: ReadonlySet<string> = new Set(['CHARGEBACK_REQUESTED', 'CHARGEBACK_DISPUTE', 'AWAITING_CHARGEBACK_REVERSAL']);
// A failure notice (deleted, card refused, risk analysis) is only false when the account says the money is in or went back out.
export const ASAAS_MONEY_STATUSES: ReadonlySet<string> = new Set([...ASAAS_PAID_STATUSES, ...ASAAS_REFUNDED_STATUSES, ...ASAAS_CHARGEBACK_STATUSES, 'REFUND_REQUESTED', 'REFUND_IN_PROGRESS', 'DUNNING_RECEIVED']);

// Money that already cleared (Asaas RECEIVED / RECEIVED_IN_CASH): what a PAYMENT_RECEIVED notice must be backed by. CONFIRMED (a card approved, not yet settled) is not enough.
export const ASAAS_SETTLED_STATUSES: ReadonlySet<string> = new Set(['RECEIVED', 'RECEIVED_IN_CASH']);
// The provider's own names for the two "paid" notices; the charge module folds both into one approval, the product tells them apart.
export const ASAAS_NOTICE = { PAYMENT_CONFIRMED: 'PAYMENT_CONFIRMED', PAYMENT_RECEIVED: 'PAYMENT_RECEIVED' } as const;

// What a payment notice claims, checked against the company's own Stripe account before the charge moves.
export const EXPECTED_PAYMENT_STATE = { PAID: 'paid', SETTLED: 'settled', REFUNDED: 'refunded', CHARGEBACK: 'chargeback', FAILED: 'failed' } as const;
export type ExpectedPaymentState = (typeof EXPECTED_PAYMENT_STATE)[keyof typeof EXPECTED_PAYMENT_STATE];
