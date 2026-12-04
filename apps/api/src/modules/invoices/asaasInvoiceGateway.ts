// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { ASAAS_API_URL, type AsaasProviderConfig } from '@adatechnology/asaas-payment-provider';

import { SERVICE_INVOICE_STATUS, type ServiceInvoiceStatus } from './serviceInvoice.constant';

export type ProviderInvoice = {
  readonly id: string;
  readonly status: ServiceInvoiceStatus;
  readonly statusDescription: string | null;
  readonly number: string | null;
  readonly validationCode: string | null;
  readonly pdfUrl: string | null;
  readonly xmlUrl: string | null;
};

export type ScheduleInvoiceParams = {
  readonly paymentId: string;
  readonly value: number;
  readonly effectiveDate: string;
  readonly serviceDescription: string;
  readonly observations: string;
  readonly municipalServiceCode: string;
  readonly municipalServiceName: string;
  readonly taxes: Readonly<Record<string, string | number | boolean>>;
};

export type MunicipalOptions = Readonly<Record<string, unknown>>;

// The answer of a call that did not work: the provider's own descriptions (never our key or body), for the team to read.
export class AsaasInvoiceError extends Error {
  constructor(readonly status: number, readonly descriptions: readonly string[]) {
    super(`asaas invoice call failed (${status})`);
  }

  get isTemporary(): boolean {
    return this.status === 0 || this.status === 429 || this.status >= 500;
  }
}

const TIMEOUT_MILLISECONDS = 20_000;
const FILE_MAXIMUM_BYTES = 5 * 1024 * 1024;

// Only the provider's own https addresses are fetched: a changed payload never makes us read another host.
export function isProviderFileUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && (parsed.hostname === 'asaas.com' || parsed.hostname.endsWith('.asaas.com'));
  } catch {
    return false;
  }
}

function textOrNull(value: unknown): string | null {
  return typeof value === 'string' && value !== '' ? value : null;
}

function statusOf(value: unknown): ServiceInvoiceStatus {
  const lowered = typeof value === 'string' ? value.toLowerCase() : '';
  return (Object.values(SERVICE_INVOICE_STATUS) as string[]).includes(lowered) ? lowered as ServiceInvoiceStatus : SERVICE_INVOICE_STATUS.ERROR;
}

export function readProviderInvoice(value: unknown): ProviderInvoice {
  const record = typeof value === 'object' && value !== null ? value as Record<string, unknown> : {};
  const id = textOrNull(record['id']);
  if (!id) throw new AsaasInvoiceError(502, ['Resposta sem identificador da nota']);
  return {
    id, status: statusOf(record['status']), statusDescription: textOrNull(record['statusDescription']), number: textOrNull(record['number']),
    validationCode: textOrNull(record['validationCode']), pdfUrl: textOrNull(record['pdfUrl']), xmlUrl: textOrNull(record['xmlUrl']),
  };
}

function descriptionsOf(body: unknown): string[] {
  const errors = (body as { readonly errors?: unknown } | null)?.errors;
  if (!Array.isArray(errors)) return [];
  return errors.map((item) => textOrNull((item as { readonly description?: unknown }).description)).filter((item): item is string => item !== null).slice(0, 5);
}

// NFS-e calls of the Asaas API (no SDK covers them yet): schedule, issue now, read, cancel, the city's requirements and the fiscal setup of the account.
export function createAsaasInvoiceGateway(config: Pick<AsaasProviderConfig, 'apiKey' | 'environment' | 'fetch'>) {
  const baseUrl = ASAAS_API_URL[config.environment];
  const doFetch = config.fetch ?? fetch;
  async function call(request: { readonly method: 'GET' | 'POST'; readonly path: string; readonly body?: unknown }): Promise<unknown> {
    let response: Response;
    try {
      response = await doFetch(`${baseUrl}${request.path}`, {
        method: request.method, headers: { access_token: config.apiKey, 'content-type': 'application/json', 'user-agent': 'reservada' },
        ...(request.body === undefined ? {} : { body: JSON.stringify(request.body) }), signal: AbortSignal.timeout(TIMEOUT_MILLISECONDS),
      });
    } catch {
      throw new AsaasInvoiceError(0, ['O Asaas não respondeu']);
    }
    const body = await response.json().catch(() => null) as unknown;
    if (!response.ok) throw new AsaasInvoiceError(response.status, descriptionsOf(body));
    return body;
  }
  return {
    async schedule(params: ScheduleInvoiceParams): Promise<ProviderInvoice> {
      return readProviderInvoice(await call({ method: 'POST', path: '/invoices', body: {
        payment: params.paymentId, value: params.value, deductions: 0, effectiveDate: params.effectiveDate, serviceDescription: params.serviceDescription, observations: params.observations,
        municipalServiceId: null, municipalServiceCode: params.municipalServiceCode, municipalServiceName: params.municipalServiceName, taxes: params.taxes,
      } }));
    },
    authorize: async (providerInvoiceId: string): Promise<ProviderInvoice> => readProviderInvoice(await call({ method: 'POST', path: `/invoices/${encodeURIComponent(providerInvoiceId)}/authorize` })),
    read: async (providerInvoiceId: string): Promise<ProviderInvoice> => readProviderInvoice(await call({ method: 'GET', path: `/invoices/${encodeURIComponent(providerInvoiceId)}` })),
    cancel: async (providerInvoiceId: string): Promise<ProviderInvoice> => readProviderInvoice(await call({ method: 'POST', path: `/invoices/${encodeURIComponent(providerInvoiceId)}/cancel` })),
    municipalOptions: async (): Promise<MunicipalOptions> => (await call({ method: 'GET', path: '/fiscalInfo/municipalOptions' })) as MunicipalOptions,
    // Multipart because the city may ask for the A1 certificate file; the password goes only in this call.
    async saveFiscalInfo(params: { readonly fields: Readonly<Record<string, string>>; readonly certificate?: { readonly pfx: Uint8Array; readonly password: string } | undefined }): Promise<void> {
      const form = new FormData();
      for (const [name, value] of Object.entries(params.fields)) form.append(name, value);
      if (params.certificate) {
        form.append('certificateFile', new Blob([params.certificate.pfx], { type: 'application/x-pkcs12' }), 'certificado.pfx');
        form.append('certificatePassword', params.certificate.password);
      }
      let response: Response;
      try {
        response = await doFetch(`${baseUrl}/fiscalInfo`, { method: 'POST', headers: { access_token: config.apiKey, 'user-agent': 'reservada' }, body: form, signal: AbortSignal.timeout(TIMEOUT_MILLISECONDS) });
      } catch {
        throw new AsaasInvoiceError(0, ['O Asaas não respondeu']);
      }
      if (!response.ok) throw new AsaasInvoiceError(response.status, descriptionsOf(await response.json().catch(() => null)));
    },
    // The PDF and XML live at the provider's address: copied once to our bucket, so the link we hand out is always ours and short-lived.
    async download(url: string): Promise<Buffer> {
      if (!isProviderFileUrl(url)) throw new AsaasInvoiceError(502, ['Endereço do arquivo inválido']);
      const response = await doFetch(url, { signal: AbortSignal.timeout(TIMEOUT_MILLISECONDS) }).catch(() => undefined);
      if (!response?.ok) throw new AsaasInvoiceError(response?.status ?? 0, ['Arquivo da nota indisponível']);
      const bytes = Buffer.from(await response.arrayBuffer());
      if (bytes.length > FILE_MAXIMUM_BYTES) throw new AsaasInvoiceError(502, ['Arquivo da nota grande demais']);
      return bytes;
    },
  };
}

export type AsaasInvoiceGateway = ReturnType<typeof createAsaasInvoiceGateway>;
