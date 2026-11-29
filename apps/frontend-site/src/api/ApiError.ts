// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { t } from '../i18n/messages';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  // Server refusals that name a field (`details[].path`), so the form can anchor each message on its input.
  readonly fieldErrors: Readonly<Record<string, string>>;

  constructor(params: { status: number; code: string; message: string; fieldErrors?: Readonly<Record<string, string>> }) {
    super(params.message);
    this.name = 'ApiError';
    this.status = params.status;
    this.code = params.code;
    this.fieldErrors = params.fieldErrors ?? {};
  }
}

export function genericErrorMessage(): string {
  return t('common.errors.generic');
}

export function describeError(error: unknown): string {
  return error instanceof ApiError ? error.message : genericErrorMessage();
}
