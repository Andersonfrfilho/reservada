// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// What Asaas calls a payment that really is the company's money: received, or confirmed (card), or received in cash. Anything else (pending, overdue, refunded) is not.
export const ASAAS_PAID_STATUSES: ReadonlySet<string> = new Set(['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH']);

export const PAYMENT_LINK_CHARGE_PREFIX = 'link:';
export const EXTERNAL_REFERENCE_SEPARATOR = '#';
export const PAYMENT_LOOKUP_TIMEOUT_MS = 15_000;
export const HTTP_NOT_FOUND = 404;
