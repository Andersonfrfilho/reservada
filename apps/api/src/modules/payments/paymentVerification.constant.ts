// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// What a payment notice claims, checked against the company's own Stripe account before the charge moves.
export const EXPECTED_PAYMENT_STATE = { PAID: 'paid', SETTLED: 'settled', REFUNDED: 'refunded', CHARGEBACK: 'chargeback', FAILED: 'failed' } as const;
export type ExpectedPaymentState = (typeof EXPECTED_PAYMENT_STATE)[keyof typeof EXPECTED_PAYMENT_STATE];
