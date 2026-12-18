// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { authorizedFetch, request } from './http';

export type FiscalEnvironment = 'homologacao' | 'producao';

export type FiscalSettings = {
  isAutoIssueEnabled: boolean;
  environment: FiscalEnvironment;
  municipalityIbgeCode: string;
  simplesOption: '1' | '2' | '3';
  simplesRegime: '1' | '2' | '3';
  nationalTaxCode: string;
  nbsCode: string;
  municipalServiceCode: string;
  serviceDescription: string;
  issRate: number;
  isIssRetained: boolean;
  dpsSeries: string;
  upcomingDpsNumber: number;
  taxSituationCode: string;
  taxClassificationCode: string;
  operationIndicatorCode: string;
  finalConsumerIndicator: '' | '0' | '1';
  isIbsCbsGroupSent: boolean;
  isProductionConfirmed: boolean;
  hasCertificate: boolean;
  missing: string[];
  canIssue: boolean;
  block: string | null;
};
export type FiscalSettingsInput = Omit<FiscalSettings, 'isProductionConfirmed' | 'hasCertificate' | 'missing' | 'canIssue' | 'block' | 'productionConfirmedAt' | 'upcomingDpsNumber'> & { confirmProduction?: boolean; nextDpsNumber?: number };

export type InvoiceStatus = 'pending' | 'authorized' | 'rejected' | 'needs_taker_document' | 'failed' | 'cancelled';
export type StaffInvoice = {
  id: string; status: InvoiceStatus; statusDescription: string | null; amountCents: number; number: string | null; environment: string | null; attempts: number;
  hasPdf: boolean; hasXml: boolean; authorizedAt: string | null; createdAt: string; canReissue: boolean; isReplacement: boolean;
  jobAttempts: number | null; maxAttempts: number; nextRunAt: string | null;
  isManual: boolean; description: string | null; items: readonly ManualInvoiceItem[];
};

export type ManualInvoiceItem = { readonly description: string; readonly quantity: number; readonly unitCents: number };
export type ManualInvoiceSuggestion = {
  reservationCode: string; reservationValueCents: number; invoicedCents: number; environment: FiscalEnvironment | null;
  canIssue: boolean; block: string | null; defaultDescription: string;
};
export type ManualInvoiceInput = {
  readonly reservationId: string; readonly items: readonly ManualInvoiceItem[]; readonly takerDocument?: string; readonly confirmProduction?: boolean;
};

export const getFiscalSettings = (): Promise<FiscalSettings> => request('/company/fiscal-settings');
export const saveFiscalSettings = (input: FiscalSettingsInput): Promise<FiscalSettings> => request('/company/fiscal-settings', { method: 'PUT', body: input });
export const testFiscalConnection = (): Promise<{ ok: boolean; message: string }> => request('/company/fiscal-settings/test', { method: 'POST' });
export const listReservationInvoices = (reservationId: string): Promise<StaffInvoice[]> => request(`/reservations/${reservationId}/invoices`);
export const getManualInvoiceSuggestion = (reservationId: string): Promise<ManualInvoiceSuggestion> => request(`/reservations/${reservationId}/invoice-suggestion`);
export const issueManualInvoice = (input: ManualInvoiceInput): Promise<StaffInvoice> =>
  request(`/reservations/${input.reservationId}/invoices/manual`, {
    method: 'POST',
    body: { items: input.items, ...(input.takerDocument ? { takerDocument: input.takerDocument } : {}), ...(input.confirmProduction ? { confirmProduction: true } : {}) },
  });
export const reissueInvoice = (params: { readonly invoiceId: string; readonly confirmProduction?: boolean }): Promise<StaffInvoice> =>
  request(`/invoices/${params.invoiceId}/reissue`, { method: 'POST', body: { confirmProduction: params.confirmProduction === true } });
export const cancelInvoice = (params: { readonly invoiceId: string; readonly reason: string }): Promise<StaffInvoice> =>
  request(`/invoices/${params.invoiceId}/cancel`, { method: 'POST', body: { reason: params.reason } });
export const issueInvoiceWithDocument = (params: { readonly invoiceId: string; readonly document: string }): Promise<StaffInvoice> =>
  request(`/invoices/${params.invoiceId}/taker-document`, { method: 'PUT', body: { document: params.document } });

// The file comes through the signed-in request (a plain link would not carry the token).
export async function downloadInvoiceFile(params: { readonly invoiceId: string; readonly kind: 'pdf' | 'xml'; readonly number: string | null }): Promise<void> {
  const response = await authorizedFetch(`/v1/invoices/${params.invoiceId}/files/${params.kind}`);
  if (!response.ok) throw new Error('Não foi possível baixar o arquivo da nota.');
  const url = URL.createObjectURL(await response.blob());
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `nfse-${params.number ?? 'nota'}.${params.kind}`;
  anchor.click();
  URL.revokeObjectURL(url);
}
