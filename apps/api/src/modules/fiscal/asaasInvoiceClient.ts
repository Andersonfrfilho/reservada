// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { ASAAS_API_URL, type FetchLike } from '@adatechnology/asaas-payment-provider';

import type { PaymentEnvironment } from '@/modules/payments/paymentConnection.constant';

import { INVOICE_FILE_HOST_SUFFIXES, INVOICE_FILE_MAXIMUM_BYTES } from './fiscal.constant';

const REQUEST_TIMEOUT_MS = 15_000;
const USER_AGENT = 'reservada-fiscal/1.0';
const HTTP_TOO_MANY_REQUESTS = 429;
const HTTP_CLIENT_ERROR_FLOOR = 400;
const HTTP_SERVER_ERROR_FLOOR = 500;

// `isPermanent`: the provider said no for a reason a retry will not change (bad data, fiscal setup missing); the team fixes it. The rest (network, 5xx, 429) is tried again.
export class AsaasInvoiceError extends Error {
  constructor(message: string, readonly isPermanent: boolean, readonly httpStatus?: number) {
    super(message);
    this.name = 'AsaasInvoiceError';
  }
}

export type ProviderInvoice = {
  readonly id: string;
  readonly status: string;
  readonly statusDescription: string | null;
  readonly number: string | null;
  readonly validationCode: string | null;
  readonly pdfUrl: string | null;
  readonly xmlUrl: string | null;
  readonly payment: string | null;
  readonly externalReference: string | null;
};

export type ScheduleInvoiceBody = {
  readonly payment: string;
  readonly externalReference: string;
  readonly serviceDescription: string;
  readonly observations?: string;
  readonly value: number;
  readonly effectiveDate: string;
  readonly municipalServiceCode: string;
  readonly municipalServiceName: string;
  readonly updatePayment: false;
  readonly taxes: { readonly retainIss: boolean; readonly iss: number; readonly cofins: number; readonly csll: number; readonly inss: number; readonly ir: number; readonly pis: number };
};

function text(value: unknown): string | null {
  return typeof value === 'string' && value !== '' ? value : null;
}

function toProviderInvoice(raw: Record<string, unknown>): ProviderInvoice {
  return {
    id: String(raw['id'] ?? ''), status: String(raw['status'] ?? ''), statusDescription: text(raw['statusDescription']), number: text(raw['number']),
    validationCode: text(raw['validationCode']), pdfUrl: text(raw['pdfUrl']), xmlUrl: text(raw['xmlUrl']), payment: text(raw['payment']), externalReference: text(raw['externalReference']),
  };
}

function describeProviderError(body: unknown): string {
  const errors = (body as { readonly errors?: ReadonlyArray<{ readonly description?: unknown }> } | null)?.errors;
  const first = errors?.[0]?.description;
  return typeof first === 'string' && first !== '' ? first.slice(0, 300) : 'O Asaas recusou a nota';
}

// The slice of the Asaas fiscal API the product uses (the SDK does not cover it). The key lives only inside this object; it never reaches a log, an error or a response.
export class AsaasInvoiceClient {
  private readonly baseUrl: string;

  constructor(private readonly config: { readonly apiKey: string; readonly environment: PaymentEnvironment; readonly fetch?: FetchLike | undefined }) {
    this.baseUrl = ASAAS_API_URL[config.environment];
  }

  async schedule(body: ScheduleInvoiceBody): Promise<ProviderInvoice> {
    return toProviderInvoice(await this.call('POST', '/invoices', body));
  }

  async authorize(id: string): Promise<ProviderInvoice> {
    return toProviderInvoice(await this.call('POST', `/invoices/${encodeURIComponent(id)}/authorize`));
  }

  async get(id: string): Promise<ProviderInvoice> {
    return toProviderInvoice(await this.call('GET', `/invoices/${encodeURIComponent(id)}`));
  }

  async cancel(id: string): Promise<ProviderInvoice> {
    return toProviderInvoice(await this.call('POST', `/invoices/${encodeURIComponent(id)}/cancel`));
  }

  // A note already scheduled for this payment (a repeated job after a crash must not create a second one).
  async findByPayment(paymentId: string, externalReference: string): Promise<ProviderInvoice | undefined> {
    const page = await this.call('GET', `/invoices?payment=${encodeURIComponent(paymentId)}&limit=20`);
    const data = (page as { readonly data?: ReadonlyArray<Record<string, unknown>> }).data ?? [];
    const found = data.map(toProviderInvoice).find((invoice) => invoice.externalReference === externalReference);
    return found;
  }

  async listMunicipalServices(description: string): Promise<ReadonlyArray<{ readonly id: string; readonly code: string; readonly name: string }>> {
    const page = await this.call('GET', `/fiscalInfo/services?limit=20&description=${encodeURIComponent(description)}`);
    const data = (page as { readonly data?: ReadonlyArray<Record<string, unknown>> }).data ?? [];
    return data.map((item) => ({ id: String(item['id'] ?? ''), code: String(item['issCode'] ?? item['code'] ?? ''), name: String(item['description'] ?? '') }));
  }

  // The PDF or XML of an authorized note, only from the provider's own host and up to a size ceiling.
  async download(url: string): Promise<{ readonly bytes: Uint8Array; readonly contentType: string }> {
    const parsed = new URL(url);
    const isProviderHost = parsed.protocol === 'https:' && INVOICE_FILE_HOST_SUFFIXES.some((suffix) => parsed.hostname === suffix.slice(1) || parsed.hostname.endsWith(suffix));
    if (!isProviderHost) throw new AsaasInvoiceError('Endereço de arquivo fora do Asaas', true);
    const response = await this.request(url, { method: 'GET', headers: { 'user-agent': USER_AGENT } });
    if (!response.ok) throw new AsaasInvoiceError('Não foi possível baixar o arquivo da nota', response.status < HTTP_SERVER_ERROR_FLOOR && response.status !== HTTP_TOO_MANY_REQUESTS, response.status);
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength === 0 || bytes.byteLength > INVOICE_FILE_MAXIMUM_BYTES) throw new AsaasInvoiceError('Arquivo da nota vazio ou grande demais', true);
    return { bytes, contentType: response.headers.get('content-type')?.split(';')[0]?.trim() ?? 'application/octet-stream' };
  }

  private async call(method: 'GET' | 'POST', path: string, body?: unknown): Promise<Record<string, unknown>> {
    const response = await this.request(`${this.baseUrl}${path}`, {
      method, headers: { access_token: this.config.apiKey, 'user-agent': USER_AGENT, 'content-type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const parsed = await response.json().catch(() => null) as Record<string, unknown> | null;
    if (response.ok && parsed) return parsed;
    const isPermanent = response.status >= HTTP_CLIENT_ERROR_FLOOR && response.status < HTTP_SERVER_ERROR_FLOOR && response.status !== HTTP_TOO_MANY_REQUESTS;
    throw new AsaasInvoiceError(isPermanent ? describeProviderError(parsed) : 'O Asaas não respondeu direito', isPermanent, response.status);
  }

  private async request(url: string, init: RequestInit): Promise<Response> {
    const send = this.config.fetch ?? ((input: string, options?: RequestInit) => fetch(input, options));
    try {
      return await send(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    } catch {
      throw new AsaasInvoiceError('Falha de rede ao falar com o Asaas', false);
    }
  }
}
