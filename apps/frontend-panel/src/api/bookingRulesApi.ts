// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { request } from './http';

export type SecurityDepositMode = 'none' | 'pre_authorization' | 'pix';
export type CancellationBand = { minDaysBeforeCheckIn: number; refundPercent: number };

export type BookingRules = {
  isPrepaidBookingEnabled: boolean;
  holdMinutesByChannel: { whatsapp: number; site: number; panel: number };
  boletoExtraBusinessDays: number;
  boletoMinDaysBeforeCheckIn: number;
  depositPercent: number;
  balanceDueDaysBeforeCheckIn: number;
  balanceReminderDaysBeforeDue: number;
  securityDeposit: { mode: SecurityDepositMode; defaultAmountCents: number };
  cancellationBands: CancellationBand[];
  maxActiveHoldsPerContact: number;
};

export function fetchBookingRules(): Promise<BookingRules> {
  return request('/company/booking-rules');
}

export function saveBookingRules(rules: BookingRules): Promise<BookingRules> {
  return request('/company/booking-rules', { method: 'PUT', body: rules });
}
