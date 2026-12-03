// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { GuestCharge, GuestPayment } from '../api/types';

export type PaymentStepView =
  | { readonly kind: 'hidden' }
  | { readonly kind: 'creating' }
  | { readonly kind: 'failed' }
  | { readonly kind: 'pay'; readonly charge: GuestCharge };

// The payment step exists only when the server sent `payment` (the company charges its holds): an absent, empty or already paid payment shows nothing.
export function paymentStepOf(payment: GuestPayment | undefined): PaymentStepView {
  if (payment === undefined) return { kind: 'hidden' };
  if (payment.state === 'charge_pending') return { kind: 'creating' };
  if (payment.state === 'charge_failed') return { kind: 'failed' };
  if (payment.state !== 'ready') return { kind: 'hidden' };
  const charge = payment.charges.find((candidate) => candidate.status === 'pending');
  return charge === undefined ? { kind: 'hidden' } : { kind: 'pay', charge };
}

// The payments component speaks Portuguese and English; the other site languages bring their own words (`payment.payer.*`), and the numbers and dates follow the closest of the two.
export type PayerLocale = 'pt-BR' | 'en';
export function payerLocaleOf(siteLocale: string): PayerLocale {
  return siteLocale === 'en' ? 'en' : 'pt-BR';
}

// The `PaymentsMessages` keys the payer card reads; each one is `payment.payer.<key>` in the locale files.
export const PAYER_MESSAGE_KEYS = [
  'payerCardTitle', 'payerAmountLabel', 'payerApprovedTitle', 'payerApprovedText', 'payerExpiredTitle', 'payerExpiredText', 'payerPendingTitle', 'payerPendingText',
  'payerExpiresIn', 'payerExpiresAt', 'daysSuffix', 'payerPixTitle', 'payerPixSteps', 'pixQrAlt', 'pixCopyPaste', 'payerPixCopy', 'payerCardButton', 'openInNewTab',
  'payerBoletoTitle', 'boletoLine', 'payerBoletoCopy', 'payerBoletoPdf', 'copied', 'copyFailed', 'copy',
] as const;
