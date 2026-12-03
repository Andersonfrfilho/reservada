// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export const HOLD_CHANNELS = ['whatsapp', 'site', 'panel'] as const;
export const SECURITY_DEPOSIT_MODES = ['none', 'pre_authorization', 'pix'] as const;

export const BOOKING_RULES_LIMITS = {
  holdMinutes: { minimum: 15, maximum: 10_080 },
  boletoExtraBusinessDays: { minimum: 0, maximum: 10 },
  boletoMinDaysBeforeCheckIn: { minimum: 0, maximum: 365 },
  depositPercent: { minimum: 1, maximum: 100 },
  balanceDueDaysBeforeCheckIn: { minimum: 0, maximum: 90 },
  balanceReminderDaysBeforeDue: { minimum: 0, maximum: 30 },
  securityDepositAmountCents: { minimum: 0, maximum: 100_000_000 },
  cancellationBandDays: { minimum: 0, maximum: 730 },
  cancellationBandCount: { minimum: 1, maximum: 10 },
  maxActiveHoldsPerContact: { minimum: 1, maximum: 20 },
} as const;

// Product defaults (spec 007 §4); a company changes them on the panel, and the stored value only carries what it set.
export const BOOKING_RULES_DEFAULTS = {
  isPrepaidBookingEnabled: false,
  holdMinutesByChannel: { whatsapp: 120, site: 1440, panel: 1440 },
  boletoExtraBusinessDays: 3,
  boletoMinDaysBeforeCheckIn: 10,
  // A package may override the deposit later (details.pricing); until then every package uses this one.
  depositPercent: 50,
  balanceDueDaysBeforeCheckIn: 7,
  balanceReminderDaysBeforeDue: 3,
  securityDeposit: { mode: 'none', defaultAmountCents: 0 },
  cancellationBands: [
    { minDaysBeforeCheckIn: 60, refundPercent: 100 },
    { minDaysBeforeCheckIn: 30, refundPercent: 50 },
    { minDaysBeforeCheckIn: 0, refundPercent: 0 },
  ],
  maxActiveHoldsPerContact: 2,
} as const;
