// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { LOCALE_PATH_SEGMENTS } from '../../../api/src/shared/i18n/siteLocales';
import { CURRENT_LOCALE } from '../i18n/currentLocale';
import { hasMessage, t } from '../i18n/messages';
import { ApiError, genericErrorMessage } from './ApiError';

const LANG_PARAM = 'lang';

// Every public call carries the page's language (`?lang=en`): the API answers with the company's texts already in it and stores it on what the guest sends.
export function withSiteLocale(path: string): string {
  const segment = LOCALE_PATH_SEGMENTS[CURRENT_LOCALE];
  if (segment === '' || !path.startsWith('/v1/public/')) return path;
  return `${path}${path.includes('?') ? '&' : '?'}${LANG_PARAM}=${segment}`;
}

type ErrorEnvelope = { readonly error?: { readonly code?: string; readonly message?: string; readonly details?: unknown } };

function readFieldErrors(details: unknown): Record<string, string> {
  if (!Array.isArray(details)) return {};
  const result: Record<string, string> = {};
  for (const detail of details as { path?: unknown; message?: unknown }[]) {
    if (typeof detail.path === 'string' && typeof detail.message === 'string' && result[detail.path] === undefined) result[detail.path] = detail.message;
  }
  return result;
}

// The server answers in Portuguese: for the known refusals the visitor's language wins, anything else keeps the server text.
function localizeServerMessage(code: string, serverMessage: string): string {
  const key = `common.errors.${code}`;
  return CURRENT_LOCALE !== 'pt-BR' && hasMessage(key) ? t(key) : serverMessage;
}

type LocalizeFieldErrorsParams = { readonly fieldErrors: Record<string, string>; readonly serverMessage: string; readonly message: string };

function localizeFieldErrors({ fieldErrors, serverMessage, message }: LocalizeFieldErrorsParams): Record<string, string> {
  if (message === serverMessage) return fieldErrors;
  return Object.fromEntries(Object.entries(fieldErrors).map(([path, text]) => [path, text === serverMessage ? message : text]));
}

export async function request<TResponse>(path: string, init: { method?: string; body?: unknown } = {}): Promise<TResponse> {
  let response: Response;
  try {
    const options: RequestInit = { method: init.method ?? 'GET', credentials: 'include' };
    if (init.body instanceof FormData) {
      options.body = init.body;
    } else if (init.body !== undefined) {
      options.headers = { 'Content-Type': 'application/json' };
      options.body = JSON.stringify(init.body);
    }
    response = await fetch(withSiteLocale(path), options);
  } catch {
    throw new ApiError({ status: 0, code: 'NETWORK_ERROR', message: t('common.errors.NETWORK_ERROR') });
  }
  if (response.status === 204) return undefined as TResponse;
  const payload: unknown = await response.json().catch(() => undefined);
  if (!response.ok) {
    const envelope = (payload ?? {}) as ErrorEnvelope;
    const code = envelope.error?.code ?? 'UNKNOWN';
    const serverMessage = envelope.error?.message ?? genericErrorMessage();
    const message = localizeServerMessage(code, serverMessage);
    throw new ApiError({
      status: response.status,
      code,
      message,
      fieldErrors: localizeFieldErrors({ fieldErrors: readFieldErrors(envelope.error?.details), serverMessage, message }),
    });
  }
  return (payload as { readonly data: TResponse }).data;
}
