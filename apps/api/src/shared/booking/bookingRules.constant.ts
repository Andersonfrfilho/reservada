// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export const HOLD_CHANNELS = ['whatsapp', 'site', 'panel'] as const;
// `required`: a reservation made inside the cancellation deadline owes the deposit, by any payment method (owner decision 2026-12-04).
// How a priced stay is charged: `full` = the whole total when booking (no deposit, no balance to collect later; owner decision 2026-12-05, the pilot
// client wants the flow fully mechanical); `deposit` = a deposit now and the balance before the check-in.
export const PAYMENT_PLANS = ['full', 'deposit'] as const;
// Who charges Pix and boleto: `stripe` (the company's Stripe account, as always) or `asaas` (its Asaas account, when connected, tested and with the webhook token; otherwise Stripe stays).
export const PAYMENT_GATEWAYS = ['stripe', 'asaas'] as const;
export const SECURITY_DEPOSIT_MODES = ['none', 'required'] as const;
// Stored before that decision: the old modes named a payment method; any of them now means the deposit is charged.
export const LEGACY_SECURITY_DEPOSIT_MODES: readonly string[] = ['pre_authorization', 'pix'];

export const BOOKING_RULES_LIMITS = {
  holdMinutes: { minimum: 15, maximum: 10_080 },
  boletoExtraBusinessDays: { minimum: 0, maximum: 10 },
  boletoMinDaysBeforeCheckIn: { minimum: 0, maximum: 365 },
  cardMinDaysBeforeCheckIn: { minimum: 0, maximum: 365 },
  depositPercent: { minimum: 1, maximum: 100 },
  balanceDueDaysBeforeCheckIn: { minimum: 0, maximum: 90 },
  balanceReminderDaysBeforeDue: { minimum: 0, maximum: 30 },
  securityDepositAmountCents: { minimum: 0, maximum: 100_000_000 },
  cancellationDeadlineDays: { minimum: 0, maximum: 365 },
  securityDepositGuestRulesLength: { minimum: 0, maximum: 2000 },
  cancellationBandDays: { minimum: 0, maximum: 730 },
  cancellationBandCount: { minimum: 1, maximum: 10 },
  // The guest's own cancellation of a PAID reservation (owner decision 2026-12-07): last day (counted before the check-in) to ask, and how many paid ones a guest may cancel in a calendar year (0 = no limit).
  guestCancelMinDaysBeforeCheckIn: { minimum: 0, maximum: 365 },
  guestCancelLimitPerYear: { minimum: 0, maximum: 20 },
  maxActiveHoldsPerContact: { minimum: 1, maximum: 20 },
  maxActiveHoldsPerIp: { minimum: 1, maximum: 50 },
  // Card installments (no interest to the guest; the company bears the gateway fee): how many at most and the smallest installment.
  cardMaxInstallments: { minimum: 1, maximum: 12 },
  cardMinInstallmentCents: { minimum: 100, maximum: 100_000_000 },
  // The discount the company gives for paying by Pix (it saves the gateway fee), in percent of what is charged.
  pixDiscountPercent: { minimum: 0, maximum: 20 },
} as const;

// Product defaults (spec 007 §4); a company changes them on the panel, and the stored value only carries what it set.
export const BOOKING_RULES_DEFAULTS = {
  isPrepaidBookingEnabled: false,
  paymentPlan: 'full',
  // Asaas takes Pix, boleto and the card (installments) once it is connected, tested and has the webhook token; until then (or without it) Stripe keeps charging. Stripe stays for Apple Pay and Google Pay.
  paymentGateway: 'asaas',
  // With one payment of the whole total, the site summary shows only the total; on, it also shows "paid now" and the deadline.
  isPaymentDetailInSummary: false,
  // The site hold is short (security review 2026-12-05): an unpaid hold blocks the dates for everyone else, and the site guest is paying right there.
  holdMinutesByChannel: { whatsapp: 120, site: 60, panel: 1440 },
  boletoExtraBusinessDays: 3,
  boletoMinDaysBeforeCheckIn: 10,
  // Check-in closer than this: only Pix (a card paid at the last minute is the riskiest to be disputed). 0 = card always.
  cardMinDaysBeforeCheckIn: 3,
  // A package may override the deposit later (details.pricing); until then every package uses this one.
  depositPercent: 50,
  balanceDueDaysBeforeCheckIn: 7,
  balanceReminderDaysBeforeDue: 3,
  // Until the client's cancellation rules exist, the cancellation deadline is a number of days before the check-in, set per company.
  securityDeposit: { mode: 'none', defaultAmountCents: 0, cancellationDeadlineDays: 7, guestRules: '' },
  cancellationBands: [
    { minDaysBeforeCheckIn: 60, refundPercent: 100 },
    { minDaysBeforeCheckIn: 30, refundPercent: 50 },
    { minDaysBeforeCheckIn: 0, refundPercent: 0 },
  ],
  guestCancelMinDaysBeforeCheckIn: 7,
  guestCancelLimitPerYear: 2,
  maxActiveHoldsPerContact: 2,
  // Unpaid site holds per network address (a family or an office shares one): stops one person blocking the calendar with many phones.
  maxActiveHoldsPerIp: 4,
  // Up to 6x with no interest, each installment at least R$ 100 (client decision 2026-12-08). 1 = card only in one payment.
  cardMaxInstallments: 6,
  cardMinInstallmentCents: 10_000,
  // 3% off the stay's charge when paid by Pix (client decision 2026-12-08). 0 = no discount.
  pixDiscountPercent: 3,
} as const;
