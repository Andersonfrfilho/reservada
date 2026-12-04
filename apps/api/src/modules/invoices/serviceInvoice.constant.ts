// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Our own life of a note: `requested` (saved here, not yet at the provider) then the provider's statuses, lower-cased.
export const SERVICE_INVOICE_STATUS = {
  REQUESTED: 'requested',
  SCHEDULED: 'scheduled',
  SYNCHRONIZED: 'synchronized',
  AUTHORIZED: 'authorized',
  PROCESSING_CANCELLATION: 'processing_cancellation',
  CANCELED: 'canceled',
  CANCELLATION_DENIED: 'cancellation_denied',
  ERROR: 'error',
} as const;
export type ServiceInvoiceStatus = (typeof SERVICE_INVOICE_STATUS)[keyof typeof SERVICE_INVOICE_STATUS];

// Statuses that still move at the provider: the sync job keeps asking until one of the others.
export const PENDING_INVOICE_STATUSES: ReadonlySet<string> = new Set([SERVICE_INVOICE_STATUS.REQUESTED, SERVICE_INVOICE_STATUS.SCHEDULED, SERVICE_INVOICE_STATUS.SYNCHRONIZED, SERVICE_INVOICE_STATUS.PROCESSING_CANCELLATION]);

export const SERVICE_INVOICE_ORIGIN = { AUTOMATIC: 'automatic', PANEL: 'panel' } as const;
export type ServiceInvoiceOrigin = (typeof SERVICE_INVOICE_ORIGIN)[keyof typeof SERVICE_INVOICE_ORIGIN];

export const INVOICE_WEBHOOK_EVENT_PREFIX = 'INVOICE_';
export const INVOICE_FILE_KIND = { PDF: 'pdf', XML: 'xml' } as const;
export type InvoiceFileKind = (typeof INVOICE_FILE_KIND)[keyof typeof INVOICE_FILE_KIND];
