// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
type ErrorWithCode = { readonly code?: unknown; readonly cause?: { readonly code?: unknown } };

const STABLE_CODE = /^[A-Za-z0-9_.:-]{1,80}$/;

export function describeError(error: unknown): string {
  if (!(error instanceof Error)) return 'unknown';
  const withCode = error as ErrorWithCode;
  const code = withCode.code ?? withCode.cause?.code;
  // Only a code-shaped token: a provider's message can sit in this field and echo what the guest typed.
  return typeof code === 'string' && STABLE_CODE.test(code) ? `${error.name}:${code}` : error.name;
}

// A provider can echo what the guest typed: e-mails and any run of digits (CPF, CNPJ, phone, card) never reach a log line.
function scrubPersonalData(text: string): string {
  return text.replace(/[^\s@]+@[^\s@]+/g, '[email]').replace(/\d[\d.\-/ ]{4,}\d/g, '[number]');
}

type ProviderRefusal = { readonly httpStatus?: unknown; readonly providerCodes?: unknown };

// What a payment provider answered when it refused a call, for the log only: its HTTP status, its own error codes (code-shaped tokens) and its message, which the
// provider's SDK already stripped of e-mails and long digit runs (and cut to 200 characters). Empty for any other error.
export function describeProviderRefusal(error: unknown): { readonly httpStatus?: number; readonly providerCodes?: readonly string[]; readonly providerMessage?: string } {
  if (!(error instanceof Error)) return {};
  const refusal = error as ProviderRefusal;
  if (typeof refusal.httpStatus !== 'number') return {};
  const providerCodes = Array.isArray(refusal.providerCodes) ? refusal.providerCodes.filter((code): code is string => typeof code === 'string' && STABLE_CODE.test(code)).slice(0, 5) : [];
  return { httpStatus: refusal.httpStatus, providerCodes, providerMessage: scrubPersonalData(error.message).slice(0, 300) };
}
