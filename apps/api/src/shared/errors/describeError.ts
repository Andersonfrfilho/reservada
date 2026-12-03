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
