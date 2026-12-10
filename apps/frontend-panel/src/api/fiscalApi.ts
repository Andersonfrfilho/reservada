// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { request } from './http';

export type FiscalSettings = {
  readonly isAutoIssueEnabled: boolean;
  readonly municipalServiceCode: string;
  readonly municipalServiceName: string;
  readonly serviceDescription: string;
  readonly cnae: string;
  readonly isSimplesNacional: boolean;
  readonly issRate: number;
  readonly isIssRetained: boolean;
  readonly isReady: boolean;
};
export type FiscalSettingsInput = Omit<FiscalSettings, 'isReady'>;

export type ServiceInvoice = {
  readonly id: string;
  readonly reservationId: string;
  readonly chargeId: string;
  readonly status: string;
  readonly statusDescription: string | null;
  readonly amountCents: number;
  readonly number: string | null;
  readonly origin: 'auto' | 'manual';
  readonly hasPdf: boolean;
  readonly hasXml: boolean;
  readonly authorizedAt: string | null;
  readonly createdAt: string;
};
export type IssuableCharge = { readonly chargeId: string; readonly purpose: string; readonly amountCents: number };
export type ReservationInvoices = { readonly invoices: ServiceInvoice[]; readonly issuable: IssuableCharge[] };

export const fetchFiscalSettings = (): Promise<FiscalSettings> => request('/fiscal/settings');
export const saveFiscalSettings = (input: FiscalSettingsInput): Promise<FiscalSettings> => request('/fiscal/settings', { method: 'PUT', body: input });
export const fetchReservationInvoices = (reservationId: string): Promise<ReservationInvoices> => request(`/reservations/${reservationId}/service-invoices`);
export const issueServiceInvoice = (reservationId: string, chargeId: string): Promise<ServiceInvoice> => request(`/reservations/${reservationId}/service-invoices`, { method: 'POST', body: { chargeId } });
export const cancelServiceInvoice = (invoiceId: string): Promise<ServiceInvoice> => request(`/service-invoices/${invoiceId}/cancel`, { method: 'POST' });
export async function serviceInvoiceFileLink(invoiceId: string, kind: 'pdf' | 'xml'): Promise<string> {
  return (await request<{ url: string }>(`/service-invoices/${invoiceId}/link`, { method: 'POST', body: { kind } })).url;
}
