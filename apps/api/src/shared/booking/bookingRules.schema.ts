// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { BOOKING_RULES_DEFAULTS as DEFAULTS, BOOKING_RULES_LIMITS as LIMITS, LEGACY_SECURITY_DEPOSIT_MODES, PAYMENT_GATEWAYS, PAYMENT_PLANS, SECURITY_DEPOSIT_MODES } from './bookingRules.constant';

type Range = { readonly minimum: number; readonly maximum: number };

function boundedInteger(params: { readonly range: Range; readonly fallback: number }) {
  return z.number().int('Use um número inteiro.').min(params.range.minimum, `O mínimo é ${params.range.minimum}.`).max(params.range.maximum, `O máximo é ${params.range.maximum}.`).default(params.fallback);
}

const cancellationBandSchema = z.object({
  minDaysBeforeCheckIn: boundedInteger({ range: LIMITS.cancellationBandDays, fallback: 0 }),
  refundPercent: boundedInteger({ range: { minimum: 0, maximum: 100 }, fallback: 0 }),
});

const holdMinutes = (fallback: number) => boundedInteger({ range: LIMITS.holdMinutes, fallback });

// Every key is optional and falls back to the product default, so a stored value may carry only what the company changed.
export const bookingRulesSchema = z.object({
  isPrepaidBookingEnabled: z.boolean().default(DEFAULTS.isPrepaidBookingEnabled),
  paymentPlan: z.enum(PAYMENT_PLANS).default(DEFAULTS.paymentPlan),
  paymentGateway: z.enum(PAYMENT_GATEWAYS).default(DEFAULTS.paymentGateway),
  isPaymentDetailInSummary: z.boolean().default(DEFAULTS.isPaymentDetailInSummary),
  holdMinutesByChannel: z.object({
    whatsapp: holdMinutes(DEFAULTS.holdMinutesByChannel.whatsapp),
    site: holdMinutes(DEFAULTS.holdMinutesByChannel.site),
    panel: holdMinutes(DEFAULTS.holdMinutesByChannel.panel),
  }).prefault({}),
  boletoExtraBusinessDays: boundedInteger({ range: LIMITS.boletoExtraBusinessDays, fallback: DEFAULTS.boletoExtraBusinessDays }),
  boletoMinDaysBeforeCheckIn: boundedInteger({ range: LIMITS.boletoMinDaysBeforeCheckIn, fallback: DEFAULTS.boletoMinDaysBeforeCheckIn }),
  cardMinDaysBeforeCheckIn: boundedInteger({ range: LIMITS.cardMinDaysBeforeCheckIn, fallback: DEFAULTS.cardMinDaysBeforeCheckIn }),
  depositPercent: boundedInteger({ range: LIMITS.depositPercent, fallback: DEFAULTS.depositPercent }),
  balanceDueDaysBeforeCheckIn: boundedInteger({ range: LIMITS.balanceDueDaysBeforeCheckIn, fallback: DEFAULTS.balanceDueDaysBeforeCheckIn }),
  balanceReminderDaysBeforeDue: boundedInteger({ range: LIMITS.balanceReminderDaysBeforeDue, fallback: DEFAULTS.balanceReminderDaysBeforeDue }),
  securityDeposit: z.object({
    mode: z.preprocess((mode) => (LEGACY_SECURITY_DEPOSIT_MODES.includes(mode as string) ? 'required' : mode), z.enum(SECURITY_DEPOSIT_MODES).default(DEFAULTS.securityDeposit.mode)),
    defaultAmountCents: boundedInteger({ range: LIMITS.securityDepositAmountCents, fallback: DEFAULTS.securityDeposit.defaultAmountCents }),
    cancellationDeadlineDays: boundedInteger({ range: LIMITS.cancellationDeadlineDays, fallback: DEFAULTS.securityDeposit.cancellationDeadlineDays }),
    guestRules: z.string().trim().max(LIMITS.securityDepositGuestRulesLength.maximum, `No máximo ${LIMITS.securityDepositGuestRulesLength.maximum} caracteres.`).default(DEFAULTS.securityDeposit.guestRules),
  }).prefault({}),
  cancellationBands: z.array(cancellationBandSchema)
    .min(LIMITS.cancellationBandCount.minimum, 'Informe ao menos uma faixa de cancelamento.')
    .max(LIMITS.cancellationBandCount.maximum, `No máximo ${LIMITS.cancellationBandCount.maximum} faixas.`)
    .superRefine((bands, context) => {
      bands.forEach((band, index) => {
        const previous = bands[index - 1];
        if (previous && band.minDaysBeforeCheckIn >= previous.minDaysBeforeCheckIn) {
          context.addIssue({ code: 'custom', path: [index, 'minDaysBeforeCheckIn'], message: 'Os dias devem diminuir de uma faixa para a próxima, sem repetir.' });
        }
      });
    })
    .default(DEFAULTS.cancellationBands.map((band) => ({ ...band }))),
  guestCancelMinDaysBeforeCheckIn: boundedInteger({ range: LIMITS.guestCancelMinDaysBeforeCheckIn, fallback: DEFAULTS.guestCancelMinDaysBeforeCheckIn }),
  guestCancelLimitPerYear: boundedInteger({ range: LIMITS.guestCancelLimitPerYear, fallback: DEFAULTS.guestCancelLimitPerYear }),
  maxActiveHoldsPerContact: boundedInteger({ range: LIMITS.maxActiveHoldsPerContact, fallback: DEFAULTS.maxActiveHoldsPerContact }),
  maxActiveHoldsPerIp: boundedInteger({ range: LIMITS.maxActiveHoldsPerIp, fallback: DEFAULTS.maxActiveHoldsPerIp }),
  cardMaxInstallments: boundedInteger({ range: LIMITS.cardMaxInstallments, fallback: DEFAULTS.cardMaxInstallments }),
  cardMinInstallmentCents: boundedInteger({ range: LIMITS.cardMinInstallmentCents, fallback: DEFAULTS.cardMinInstallmentCents }),
  pixDiscountPercent: boundedInteger({ range: LIMITS.pixDiscountPercent, fallback: DEFAULTS.pixDiscountPercent }),
});

export type BookingRules = z.infer<typeof bookingRulesSchema>;
export type BookingRulesCancellationBand = BookingRules['cancellationBands'][number];

// What the company saved: complete after a panel save, possibly empty (or partial) before it.
export type StoredBookingRules = z.input<typeof bookingRulesSchema>;

// Pure: the full rules with the product defaults applied. A stored value that no longer validates falls back to the defaults.
export function resolveBookingRules(stored?: StoredBookingRules | undefined): BookingRules {
  const parsed = bookingRulesSchema.safeParse(stored ?? {});
  return parsed.success ? parsed.data : bookingRulesSchema.parse({});
}
