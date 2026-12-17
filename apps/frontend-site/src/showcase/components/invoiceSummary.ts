// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export type InvoiceStatus = 'authorized' | 'pending' | 'rejected' | 'failed' | 'needs_taker_document' | 'cancelled';

export type InvoiceSummary = {
  readonly count: number;
  // Most relevant status of the list (needs action first, then refused, waiting, authorized, cancelled); undefined with no notes.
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
