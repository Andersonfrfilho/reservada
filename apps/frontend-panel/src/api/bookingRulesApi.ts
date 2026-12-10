// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { request } from './http';

// `required`: whoever books inside the cancellation deadline pays the deposit and accepts its term (any payment method).
export type SecurityDepositMode = 'none' | 'required';
// `full`: the whole total is charged when booking; `deposit`: a deposit now and the balance before the check-in.
export type PaymentPlan = 'full' | 'deposit';
// Who charges Pix and boleto: the company's Stripe account, or its Asaas account (only when Asaas is connected, tested and has the webhook token; otherwise Stripe stays).
export type PaymentGateway = 'stripe' | 'asaas';
export type CancellationBand = { minDaysBeforeCheckIn: number; refundPercent: number };

export type BookingRules = {
  isPrepaidBookingEnabled: boolean;
  paymentPlan: PaymentPlan;
  paymentGateway: PaymentGateway;
  isPaymentDetailInSummary: boolean;
  holdMinutesByChannel: { whatsapp: number; site: number; panel: number };
  boletoExtraBusinessDays: number;
  boletoMinDaysBeforeCheckIn: number;
  guestCancelMinDaysBeforeCheckIn: number;
  guestCancelLimitPerYear: number;
  cardMinDaysBeforeCheckIn: number;
  // Card installments with no interest to the guest (the company bears the gateway fee); only the card paid through Asaas can be split.
  cardMaxInstallments: number;
  cardMinInstallmentCents: number;
  // Percent off the stay's charge when paid by Pix (0 = no discount).
  pixDiscountPercent: number;
  depositPercent: number;
  balanceDueDaysBeforeCheckIn: number;
  balanceReminderDaysBeforeDue: number;
  securityDeposit: { mode: SecurityDepositMode; defaultAmountCents: number; cancellationDeadlineDays: number; guestRules: string };
  cancellationBands: CancellationBand[];
  maxActiveHoldsPerContact: number;
  maxActiveHoldsPerIp: number;
};

export function fetchBookingRules(): Promise<BookingRules> {
  return request('/company/booking-rules');
}

export function saveBookingRules(rules: BookingRules): Promise<BookingRules> {
  return request('/company/booking-rules', { method: 'PUT', body: rules });
}
