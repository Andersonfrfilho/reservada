// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { request, requestPaged } from '@/api/http';

export type FiscalSettings = {
  readonly isAutoIssueEnabled: boolean;
  readonly municipalServiceCode: string;
  readonly municipalServiceName: string;
  readonly serviceDescription: string;
  readonly cnae: string;
  readonly isSimplesNacional: boolean;
  readonly issRate: number;
  readonly isIssRetained: boolean;
  readonly nbsCode: string;
  readonly taxSituationCode: string;
  readonly taxClassificationCode: string;
  readonly operationIndicatorCode: string;
};
export type FiscalSettingsView = FiscalSettings & { readonly isReadyToIssue: boolean; readonly providerSyncedAt: string | null };
export type MunicipalOptions = Readonly<Record<string, unknown>>;

export type ServiceInvoice = {
  readonly id: string;
  readonly reservationCode: string;
  readonly status: string;
  readonly statusDescription: string | null;
  readonly amountCents: number;
  readonly number: string | null;
  readonly hasPdf: boolean;
  readonly hasXml: boolean;
  readonly origin: string;
  readonly createdAt: string;
  readonly authorizedAt: string | null;
};
export type ChargeWithoutInvoice = { readonly chargeId: string; readonly reservationCode: string; readonly purpose: string; readonly amountCents: number; readonly paidAt: string };

const PATH = '/service-invoices';

export const serviceInvoicesApi = {
  settings: (): Promise<FiscalSettingsView> => request<FiscalSettingsView>('/fiscal-settings'),
  saveSettings: (settings: FiscalSettings): Promise<FiscalSettingsView> => request<FiscalSettingsView>('/fiscal-settings', { method: 'PUT', body: settings }),
  municipalOptions: (): Promise<MunicipalOptions> => request<MunicipalOptions>('/fiscal-settings/municipal-options'),
  register: (body: { readonly rpsSerie?: string; readonly rpsNumber?: number }): Promise<FiscalSettingsView> => request<FiscalSettingsView>('/fiscal-settings/registration', { method: 'POST', body }),
  list: (query: { readonly page: number; readonly perPage: number; readonly status?: string | undefined }) => requestPaged<ServiceInvoice>(PATH, query),
  pendingCharges: (): Promise<ChargeWithoutInvoice[]> => request<ChargeWithoutInvoice[]>(`${PATH}/pending-charges`),
  issue: (chargeId: string): Promise<ServiceInvoice> => request<ServiceInvoice>(PATH, { method: 'POST', body: { chargeId } }),
  cancel: (invoiceId: string): Promise<unknown> => request(`${PATH}/${invoiceId}/cancel`, { method: 'POST' }),
  retry: (invoiceId: string): Promise<unknown> => request(`${PATH}/${invoiceId}/retry`, { method: 'POST' }),
  refresh: (invoiceId: string): Promise<unknown> => request(`${PATH}/${invoiceId}/refresh`, { method: 'POST' }),
  fileLink: (invoiceId: string, kind: 'pdf' | 'xml'): Promise<{ url: string }> => request<{ url: string }>(`${PATH}/${invoiceId}/file-link`, { method: 'POST', body: { kind } }),
};
