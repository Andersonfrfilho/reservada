// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// The NFS-e through the company's own Asaas account: one note per paid charge, stored in `service_invoices`.
export const INVOICE_STATUS = {
  REQUESTED: 'requested', SCHEDULED: 'scheduled', SYNCHRONIZED: 'synchronized', AUTHORIZED: 'authorized',
  PROCESSING_CANCELLATION: 'processing_cancellation', CANCELED: 'canceled', CANCELLATION_DENIED: 'cancellation_denied', ERROR: 'error',
} as const;
export type InvoiceStatus = (typeof INVOICE_STATUS)[keyof typeof INVOICE_STATUS];

export const INVOICE_ORIGIN = { AUTO: 'auto', MANUAL: 'manual' } as const;
export type InvoiceOrigin = (typeof INVOICE_ORIGIN)[keyof typeof INVOICE_ORIGIN];

// Asaas status → ours. What Asaas keeps "waiting" (overdue payment, pending authorization) is still "scheduled" for the team.
export const INVOICE_STATUS_OF_PROVIDER: Readonly<Record<string, InvoiceStatus>> = {
  SCHEDULED: INVOICE_STATUS.SCHEDULED, WAITING_OVERDUE_PAYMENT: INVOICE_STATUS.SCHEDULED, PENDING: INVOICE_STATUS.SCHEDULED,
  SYNCHRONIZED: INVOICE_STATUS.SYNCHRONIZED, AUTHORIZATION_PENDING: INVOICE_STATUS.SYNCHRONIZED, AUTHORIZED: INVOICE_STATUS.AUTHORIZED,
  PROCESSING_CANCELLATION: INVOICE_STATUS.PROCESSING_CANCELLATION, CANCELED: INVOICE_STATUS.CANCELED, CANCELLATION_DENIED: INVOICE_STATUS.CANCELLATION_DENIED, ERROR: INVOICE_STATUS.ERROR,
};

export const INVOICE_FILE_PATH = '/v1/service-invoice-files';
export const INVOICE_FILE_SIGNING_CONTEXT = 'service-invoice-file';
export const INVOICE_FILE_LINK_LIFETIME_MS = 5 * 60_000;
export const INVOICE_FILE_MAXIMUM_BYTES = 5 * 1024 * 1024;
export const INVOICE_FILE_KIND = { PDF: 'pdf', XML: 'xml' } as const;
export type InvoiceFileKind = (typeof INVOICE_FILE_KIND)[keyof typeof INVOICE_FILE_KIND];

// Provider files come from the provider's own host; anything else is refused (the URL is data, not a place to fetch from).
export const INVOICE_FILE_HOST_SUFFIXES: readonly string[] = ['.asaas.com'];
