// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
type ErrorWithCode = { readonly code?: unknown; readonly cause?: { readonly code?: unknown } };

export function describeError(error: unknown): string {
  if (!(error instanceof Error)) return 'unknown';
  const withCode = error as ErrorWithCode;
  const code = withCode.code ?? withCode.cause?.code;
  return typeof code === 'string' ? `${error.name}:${code}` : error.name;
}
