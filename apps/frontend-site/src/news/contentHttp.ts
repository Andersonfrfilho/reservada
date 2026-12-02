// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
const RETRY_AFTER_HEADER = 'Retry-After';
const GENERIC_MESSAGE = 'Não foi possível concluir agora. Tente novamente em instantes.';
const RATE_LIMITED_STATUS = 429;

type ErrorEnvelope = { readonly error?: { readonly code?: string; readonly message?: string; readonly details?: unknown } };

// Shape content-ui reads to pick a friendly message (`statusCode`/`status`, `code`, `publicDetails`).
export class ContentHttpError extends Error {
  readonly statusCode: number;
  readonly status: number;
  readonly code: string | undefined;
  readonly publicDetails: Readonly<Record<string, unknown>> | undefined;

  constructor(params: { readonly status: number; readonly message: string; readonly code?: string | undefined; readonly publicDetails?: Readonly<Record<string, unknown>> | undefined }) {
    super(params.message);
    this.name = 'ContentHttpError';
    this.statusCode = params.status;
    this.status = params.status;
    this.code = params.code;
    this.publicDetails = params.publicDetails;
  }
}

export type Fetcher = (input: string, init?: RequestInit) => Promise<Response>;

function readPublicDetails(params: { readonly details: unknown; readonly response: Response }): Record<string, unknown> | undefined {
  const base = typeof params.details === 'object' && params.details !== null && !Array.isArray(params.details) ? { ...(params.details as Record<string, unknown>) } : {};
  const retryAfterSeconds = Number(params.response.headers.get(RETRY_AFTER_HEADER));
  if (params.response.status === RATE_LIMITED_STATUS && Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0) base['retryAfterSeconds'] = retryAfterSeconds;
  return Object.keys(base).length > 0 ? base : undefined;
}

export async function toContentHttpError(response: Response): Promise<ContentHttpError> {
  const payload = (await response.json().catch(() => undefined)) as ErrorEnvelope | undefined;
  return new ContentHttpError({
    status: response.status,
    message: payload?.error?.message ?? GENERIC_MESSAGE,
    code: payload?.error?.code,
    publicDetails: readPublicDetails({ details: payload?.error?.details, response }),
  });
}

export async function requestOrThrow(params: { readonly fetcher: Fetcher; readonly url: string; readonly init?: RequestInit }): Promise<Response> {
  let response: Response;
  try {
    response = await params.fetcher(params.url, params.init);
  } catch {
    throw new ContentHttpError({ status: 0, message: 'Sem conexão com o servidor. Verifique sua internet.' });
  }
  if (response.ok) return response;
  throw await toContentHttpError(response);
}

export function toQuery(params: Record<string, string | number | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== '') query.set(key, String(value));
  const text = query.toString();
  return text ? `?${text}` : '';
}
