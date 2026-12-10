// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { pixDiscountCents } from '@/shared/booking/pixDiscount';
import type { SiteLocale } from '@/shared/i18n/siteLocales';
import { formatMoney } from '@/shared/text/formatters';

import { describeDay, describeDayAtTime } from './mailText';

const BUSINESS_TIME_ZONE = 'America/Sao_Paulo';

export type PaymentTermsRow = {
  readonly status: string;
  readonly holdExpiresAt: Date | null;
  readonly paymentTotalCents: number | null;
  readonly paymentMethod?: string | null;
  readonly depositCents: number | null;
  readonly balanceCents: number | null;
  readonly balanceDueOn: string | null;
  // Card installments the guest chose (Asaas); only written to the payment-received e-mail when more than one.
  readonly paymentInstallments?: number | null;
};

// "2026-12-07" and "14:30" of an instant, in the company's time (the deadline the guest reads is local).
function localDayAndTime(instant: Date): { readonly isoDate: string; readonly time: string } {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: BUSINESS_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(instant).map((part) => [part.type, part.value]));
  return { isoDate: `${parts['year']}-${parts['month']}-${parts['day']}`, time: `${parts['hour']}:${parts['minute']}` };
}

function balanceOf(row: PaymentTermsRow, locale: SiteLocale): Record<string, string> {
  if ((row.balanceCents ?? 0) <= 0) return {};
  return { balanceAmount: formatMoney(row.balanceCents ?? 0), ...(row.balanceDueOn ? { balanceDueDate: describeDay({ isoDate: row.balanceDueOn, locale }) } : {}) };
}

// The pre-reservation that waits for payment: what to pay now (the deposit, or the whole stay), until when the dates stay held, and the balance left for later.
export function describeHoldPayment(params: { readonly row: PaymentTermsRow; readonly locale: SiteLocale; readonly pixDiscountPercent?: number | undefined }): Record<string, string> {
  const { row, locale } = params;
  if (row.status !== 'awaiting_payment' || row.paymentTotalCents === null) return {};
  const listDue = (row.depositCents ?? 0) > 0 ? row.depositCents ?? 0 : row.paymentTotalCents;
  // Paying by Pix takes the company's discount off, so the amount to pay is the Pix one.
  const dueNow = listDue - (row.paymentMethod === 'pix' ? pixDiscountCents({ amountCents: listDue, percent: params.pixDiscountPercent ?? 0 }) : 0);
  const deadline = row.holdExpiresAt ? describeDayAtTime({ ...localDayAndTime(row.holdExpiresAt), locale }) : '';
  return { amountDueNow: formatMoney(dueNow), ...(deadline ? { payUntilText: deadline } : {}), ...((row.depositCents ?? 0) > 0 ? balanceOf(row, locale) : {}) };
}

// After a payment cleared: the amount paid now and what is left (nothing when the payment was the whole stay or the balance itself).
export function describeReceivedPayment(params: { readonly row: PaymentTermsRow; readonly paidCents: number; readonly isBalance: boolean; readonly locale: SiteLocale }): Record<string, string> {
  const { row, locale } = params;
  const installments = !params.isBalance && (row.paymentInstallments ?? 0) > 1 ? { paidInstallments: String(row.paymentInstallments) } : {};
  return { paidAmount: formatMoney(params.paidCents), ...installments, ...(params.isBalance ? {} : balanceOf(row, locale)) };
}

const STAFF_METHOD_LABEL: Readonly<Record<string, string>> = { pix: 'Pix', card: 'Cartão de crédito', boleto: 'Boleto' };

// The team's e-mail about a hold: the whole amount, how the guest chose to pay and until when the dates stay held (company time, pt-BR).
export function describeStaffHold(params: { readonly hold: { readonly expiresAt: string | null; readonly paymentMethod: string; readonly totalCents: number } }): Record<string, string> {
  const { hold } = params;
  const deadline = hold.expiresAt ? describeDayAtTime({ ...localDayAndTime(new Date(hold.expiresAt)), locale: 'pt-BR' }) : '';
  return { holdTotalText: formatMoney(hold.totalCents), paymentMethodText: STAFF_METHOD_LABEL[hold.paymentMethod] ?? hold.paymentMethod, ...(deadline ? { payUntilText: deadline } : {}) };
}
