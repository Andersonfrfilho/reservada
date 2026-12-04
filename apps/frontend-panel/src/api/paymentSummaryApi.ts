// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { request } from './http';

// `GET /payments/summary`: the owner's money in the period (company time zone).
export type PaymentSummary = {
  period: { from: string; to: string };
  received: { totalCents: number; byMethod: { method: string; amountCents: number; count: number }[] };
  receivable: { pendingCents: number; pendingCount: number; balanceToChargeCents: number; balanceToChargeCount: number };
  securityDeposits: { heldCents: number; heldCount: number };
  conversion: { holds: number; confirmed: number; expired: number; waiting: number; rate: number | null };
  reversals: { refunded: number; chargebacks: number };
};

export function getPaymentSummary(period: { from: string; to: string }): Promise<PaymentSummary> {
  return request('/payments/summary', { query: { from: period.from, to: period.to } });
}

export function retryReservationCharge(reservationId: string): Promise<unknown> {
  return request(`/reservations/${reservationId}/payment/retry`, { method: 'POST' });
}
