// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { InvoiceStatus } from '@/api/invoicesApi';

export type InvoiceSummary = {
  readonly count: number;
  // Most relevant status of the list (needs action first, then refused, waiting, authorized, cancelled).
  readonly top: InvoiceStatus | undefined;
  // "none": no notes; "status": show the status pill; "count": show "N notes" in the tone of the top status.
  readonly pill: 'none' | 'status' | 'count';
  readonly alert: 'needs-document' | 'failed' | undefined;
};

const RELEVANCE: readonly InvoiceStatus[] = ['needs_taker_document', 'rejected', 'failed', 'pending', 'authorized', 'cancelled'];

export function summarizeInvoices(invoices: readonly { readonly status: InvoiceStatus }[]): InvoiceSummary {
  if (invoices.length === 0) return { count: 0, top: undefined, pill: 'none', alert: undefined };
  const top = RELEVANCE.find((status) => invoices.some((invoice) => invoice.status === status)) ?? 'cancelled';
  const alert = top === 'needs_taker_document' ? 'needs-document' : top === 'rejected' || top === 'failed' ? 'failed' : undefined;
  const pill = invoices.length === 1 || alert !== undefined ? 'status' : 'count';
  return { count: invoices.length, top, pill, alert };
}

export const CANCEL_REASON_MINIMUM_LENGTH = 15;
export const CANCEL_REASON_MAXIMUM_LENGTH = 300;

export function isCancelReasonValid(reason: string): boolean {
  const length = reason.trim().length;
  return length >= CANCEL_REASON_MINIMUM_LENGTH && length <= CANCEL_REASON_MAXIMUM_LENGTH;
}

// Only the owner cancels, and only a note the national system already authorized.
export function canCancelInvoice(params: { readonly status: InvoiceStatus; readonly isOwner: boolean }): boolean {
  return params.isOwner && params.status === 'authorized';
}

// "Tentativa 2 de 6, próxima às 14:30"; nothing when the note is not waiting on a retry job.
export function describeRetry(invoice: { readonly status: InvoiceStatus; readonly jobAttempts: number | null; readonly maxAttempts: number; readonly nextRunAt: string | null }, formatClock: (iso: string) => string): string | undefined {
  if (invoice.status !== 'pending' || invoice.jobAttempts === null) return undefined;
  const attempt = invoice.jobAttempts === 0 ? `Aguardando a primeira de ${invoice.maxAttempts} tentativas` : `Tentativa ${Math.min(invoice.jobAttempts, invoice.maxAttempts)} de ${invoice.maxAttempts}`;
  return invoice.nextRunAt ? `${attempt}, próxima às ${formatClock(invoice.nextRunAt)}` : attempt;
}

// After the reason, the cancel button waits a moment: an Enter that went on from "Continuar" (or a held key) never cancels a note by itself.
export const CANCEL_CONFIRM_ARMING_MS = 600;

export function canConfirmCancel(params: { readonly shownAt: number; readonly now: number; readonly isRepeat: boolean }): boolean {
  return !params.isRepeat && params.now - params.shownAt >= CANCEL_CONFIRM_ARMING_MS;
}
