// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export const RESERVATION_CHARGE_PURPOSE = { DEPOSIT: 'deposit', FULL: 'full', BALANCE: 'balance', SECURITY_DEPOSIT: 'security_deposit' } as const;
// The charges whose payment confirms the hold; the balance is paid on a reservation that is already confirmed.
export const HOLD_SETTLING_PURPOSES: ReadonlySet<string> = new Set([RESERVATION_CHARGE_PURPOSE.DEPOSIT, RESERVATION_CHARGE_PURPOSE.FULL]);
export type ReservationChargePurpose = (typeof RESERVATION_CHARGE_PURPOSE)[keyof typeof RESERVATION_CHARGE_PURPOSE];

export const RESERVATION_CHARGE_REFERENCE_PREFIX = 'reservation:';

// What the guest and the team read about the charge of a hold; `charge_pending` is the visible "cobrança pendente".
export const RESERVATION_PAYMENT_STATE = {
  NONE: 'none',
  CHARGE_PENDING: 'charge_pending',
  CHARGE_FAILED: 'charge_failed',
  READY: 'ready',
  PAID: 'paid',
  // Approved by the provider but not settled yet (reservation `payment_confirming`): the guest sees "approved, waiting for clearing".
  CLEARING: 'clearing',
  // Approved, never settled, and then refunded or contested while the reservation still waits (`payment_confirming`): nothing is left to wait for.
  REFUNDED: 'refunded',
  // Confirmed by the deposit, with the balance charge open: the guest still has something to pay.
  BALANCE_DUE: 'balance_due',
} as const;
export type ReservationPaymentState = (typeof RESERVATION_PAYMENT_STATE)[keyof typeof RESERVATION_PAYMENT_STATE];

// What the guest's reservation list tells about the money (never the charge itself): `received` = a payment was approved; `issue` = it was refunded or contested and none stands;
// `unknown` = the charges could not be read (never shown as "nothing was paid").
export const GUEST_PAYMENT_OUTCOME = { RECEIVED: 'received', ISSUE: 'issue', UNKNOWN: 'unknown' } as const;
export type GuestPaymentOutcome = (typeof GUEST_PAYMENT_OUTCOME)[keyof typeof GUEST_PAYMENT_OUTCOME];

// The site and the robot try the charge right away with the guest's document (never stored); the durable job only takes over after this grace.
export const CHARGE_CREATION_GRACE_MS = 120_000;
// Mirrors the quote: a boleto falls due this many days after the hold (the hold deadline already counts them).
export const BOLETO_DUE_DAYS = 3;
export const BRAZILIAN_CURRENCY = 'BRL';
// A security deposit accepted after the hold (guest area, panel conversion) gets at least this long to be paid by Pix or card.
export const SECURITY_DEPOSIT_MINIMUM_CHARGE_HOURS = 24;

export const CHARGE_DESCRIPTION = { DEPOSIT: 'Sinal da reserva', FULL: 'Pagamento da reserva', BALANCE: 'Saldo da reserva', SECURITY_DEPOSIT: 'Caução da reserva' } as const;

// `awaiting_acceptance`: the reservation owes a security deposit whose term the guest has not accepted yet: nothing is charged before the acceptance.
export const CHARGE_CREATION_OUTCOME = { CREATED: 'created', EXISTING: 'existing', DISABLED: 'disabled', CLOSED: 'closed', LAPSED: 'lapsed', AWAITING_ACCEPTANCE: 'awaiting_acceptance', AWAITING_PAYER: 'awaiting_payer' } as const;
export type ChargeCreationOutcome = (typeof CHARGE_CREATION_OUTCOME)[keyof typeof CHARGE_CREATION_OUTCOME];

// The guest waits for the right-away attempt at most this long; the durable job (and the provider lookup by reference) finishes what the response left behind.
export const INLINE_CHARGE_DEADLINE_MS = 8_000;

// The online payment of an advance dish order (not of a stay): its charges are tied to the order by `order:<id>` and never settle a reservation hold.
export const ORDER_CHARGE_REFERENCE_PREFIX = 'order:';
export const ORDER_CHARGE_PURPOSE = 'dishes';
export const ORDER_CHARGE_DESCRIPTION = 'Pedido de pratos';
// An order's Pix or card link stays payable this long; after it the guest simply asks for a new one.
export const ORDER_CHARGE_EXPIRY_HOURS = 24;
