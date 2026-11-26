// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { LoginResult } from './types';

export type ApiErrorBody = { code: string; message: string; details?: Record<string, unknown> };

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: Record<string, unknown> | undefined;

  constructor(status: number, body: ApiErrorBody) {
    super(body.message);
    this.status = status;
    this.code = body.code;
    this.details = body.details;
  }
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  formData?: FormData;
  query?: Record<string, string | number | undefined>;
  isAuthless?: boolean;
};

type AuthHooks = { onSessionLost: () => void };

let accessToken: string | undefined;
let refreshInFlight: Promise<LoginResult | undefined> | undefined;
let authHooks: AuthHooks = { onSessionLost: () => undefined };

export function setAccessToken(token: string | undefined): void {
  accessToken = token;
}

export function currentAccessToken(): string | undefined {
  return accessToken;
}

export function registerAuthHooks(hooks: AuthHooks): void {
  authHooks = hooks;
}

function buildUrl(path: string, query: RequestOptions['query']): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== '') params.set(key, String(value));
  }
  const text = params.toString();
  return text ? `/v1${path}?${text}` : `/v1${path}`;
}

async function parseError(response: Response): Promise<ApiError> {
  const payload: unknown = await response.json().catch(() => undefined);
  const error = (payload as { error?: ApiErrorBody } | undefined)?.error;
  return new ApiError(response.status, error ?? { code: 'UNKNOWN', message: 'Algo deu errado. Tente de novo.' });
}

const REFRESH_RETRY_DELAY_MS = 300;

function postRefresh(): Promise<Response | undefined> {
  return fetch('/v1/auth/refresh', { method: 'POST', credentials: 'same-origin' }).catch(() => undefined);
}

async function runRefresh(): Promise<LoginResult | undefined> {
  let response = await postRefresh();
  if (response?.status === 401) {
    // Another tab may have rotated the cookie a moment ago: one retry reads the new one.
    await new Promise((resolve) => window.setTimeout(resolve, REFRESH_RETRY_DELAY_MS));
    response = await postRefresh();
  }
  if (!response?.ok) return undefined;
  const payload = (await response.json()) as { data: LoginResult };
  accessToken = payload.data.accessToken;
  return payload.data;
}

// Single flight: every simultaneous caller in this tab shares one request.
export function refreshLogin(): Promise<LoginResult | undefined> {
  refreshInFlight ??= runRefresh().finally(() => {
    refreshInFlight = undefined;
  });
  return refreshInFlight;
}

export async function refreshSession(): Promise<string | undefined> {
  return (await refreshLogin())?.accessToken;
}

function buildInit(options: RequestOptions): RequestInit {
  const headers: Record<string, string> = {};
  if (accessToken && !options.isAuthless) headers.Authorization = `Bearer ${accessToken}`;
  const init: RequestInit = { method: options.method ?? 'GET', headers, credentials: 'same-origin' };
  if (options.formData) {
    init.body = options.formData;
  } else if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(options.body);
  }
  return init;
}

export async function request<TResult>(path: string, options: RequestOptions = {}): Promise<TResult> {
  const url = buildUrl(path, options.query);
  let response = await fetch(url, buildInit(options));
  if (response.status === 401 && !options.isAuthless) {
    const renewed = await refreshSession();
    if (!renewed) {
      authHooks.onSessionLost();
      throw await parseError(response);
    }
    response = await fetch(url, buildInit(options));
    if (response.status === 401) {
      authHooks.onSessionLost();
      throw await parseError(response);
    }
  }
  if (!response.ok) throw await parseError(response);
  if (response.status === 204) return undefined as TResult;
  const payload = (await response.json()) as { data: TResult };
  return payload.data;
}

// Full JSON body, for SDK routes whose answer is not the `{ data }` envelope (paginated lists of catalog-module).
export async function requestRaw<TResult>(path: string, options: RequestOptions = {}): Promise<TResult> {
  const url = buildUrl(path, options.query);
  let response = await fetch(url, buildInit(options));
  if (response.status === 401 && (await refreshSession())) response = await fetch(url, buildInit(options));
  if (response.status === 401) authHooks.onSessionLost();
  if (!response.ok) throw await parseError(response);
  if (response.status === 204) return undefined as TResult;
  return (await response.json()) as TResult;
}

// `fetch` for SDK clients that bring their own requests: same bearer, same renewal on 401 as `request`.
export async function authorizedFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const withToken = (): RequestInit => ({ ...init, credentials: 'same-origin', headers: { ...(init.headers as Record<string, string>), ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}) } });
  let response = await fetch(input, withToken());
  if (response.status === 401 && (await refreshSession())) response = await fetch(input, withToken());
  if (response.status === 401) authHooks.onSessionLost();
  return response;
}

export async function requestPaged<TItem>(path: string, query: RequestOptions['query']): Promise<{
  data: TItem[];
  pagination: { total: number; page: number; perPage: number };
}> {
  const url = buildUrl(path, query);
  const run = (): Promise<Response> => fetch(url, buildInit({}));
  let response = await run();
  if (response.status === 401) {
    const renewed = await refreshSession();
    if (!renewed) {
      authHooks.onSessionLost();
      throw await parseError(response);
    }
    response = await run();
  }
  if (!response.ok) throw await parseError(response);
  return (await response.json()) as { data: TItem[]; pagination: { total: number; page: number; perPage: number } };
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Algo deu errado. Tente de novo.';
}
