// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { ApiError, authorizedFetch, request, type ApiErrorBody } from './http';

export const CLOSING_GROUP_BY = { DAY: 'day', WEEK: 'week', MONTH: 'month' } as const;
export type ClosingGroupBy = (typeof CLOSING_GROUP_BY)[keyof typeof CLOSING_GROUP_BY];

export type ClosingSales = { count: number; withCouponCount: number; grossCents: number; offerDiscountCents: number; couponDiscountCents: number; netCents: number };

// `GET /payments/closing`: the closing report (fechamento) of the period, in the company's time zone.
export type PaymentClosing = {
  period: { from: string; to: string };
  groupBy: ClosingGroupBy;
  sales: ClosingSales;
  received: { totalCents: number; byMethod: { method: string; amountCents: number; count: number }[] };
  refunds: { stayCents: number; stayCount: number; chargebackCount: number };
  lost: { count: number; netCents: number };
  securityDeposits: { receivedCents: number; refundedCents: number; retainedCents: number; heldCents: number };
  receivable: { pendingCents: number; balanceToChargeCents: number };
  rows: (ClosingSales & { bucket: string; receivedCents: number; refundedCents: number })[];
  coupons: { code: string; count: number; grossCents: number; discountCents: number; netCents: number }[];
  offers: { name: string; count: number; discountCents: number }[];
  packages: (ClosingSales & { packageName: string; receivedCents: number })[];
};

type ClosingQuery = { readonly from: string; readonly to: string; readonly groupBy: ClosingGroupBy };

export function getPaymentClosing(query: ClosingQuery): Promise<PaymentClosing> {
  return request('/payments/closing', { query: { from: query.from, to: query.to, groupBy: query.groupBy } });
}

// The same report as a CSV or XLSX file, generated on the server and handed to the browser as a download.
export async function downloadPaymentClosing(query: ClosingQuery & { readonly format: 'csv' | 'xlsx' }): Promise<void> {
  const params = new URLSearchParams({ from: query.from, to: query.to, groupBy: query.groupBy, format: query.format });
  const response = await authorizedFetch(`/v1/payments/closing/export?${params.toString()}`);
  if (!response.ok) {
    const payload: unknown = await response.json().catch(() => undefined);
    throw new ApiError(response.status, (payload as { error?: ApiErrorBody } | undefined)?.error ?? { code: 'UNKNOWN', message: 'Não foi possível gerar o arquivo. Tente de novo.' });
  }
  const fileName = /filename="([^"]+)"/.exec(response.headers.get('content-disposition') ?? '')?.[1] ?? `fechamento.${query.format}`;
  const link = document.createElement('a');
  link.href = URL.createObjectURL(await response.blob());
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 0);
}
