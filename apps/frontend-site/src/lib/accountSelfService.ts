// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { ApiError, genericErrorMessage } from '../api/ApiError';
import { t } from '../i18n/messages';

export type AccountErrorField = 'currentPassword' | 'email' | 'phone' | 'general';
export type AccountError = { readonly field: AccountErrorField; readonly message: string };

const NON_DIGITS = /\D/g;
const FIELD_BY_PATH: Readonly<Record<string, AccountErrorField>> = { currentPassword: 'currentPassword', email: 'email', newEmail: 'email', phone: 'phone' };
const WRONG_PASSWORD_CODE = 'CURRENT_PASSWORD_INVALID';
const RATE_LIMIT_STATUS = 429;

// wa.me link that opens the company chat with the confirmation text already typed; only the digits of the number go in.
export function buildWhatsappLink(params: { readonly number: string; readonly message: string }): string {
  return `https://wa.me/${params.number.replace(NON_DIGITS, '')}?text=${encodeURIComponent(params.message)}`;
}

// Anchors a server refusal on the input it is about: wrong current password, the e-mail or phone named in details, a wait (429) or a general line.
export function toAccountError(error: unknown): AccountError {
  if (!(error instanceof ApiError)) return { field: 'general', message: genericErrorMessage() };
  if (error.code === WRONG_PASSWORD_CODE) return { field: 'currentPassword', message: error.message };
  for (const [path, message] of Object.entries(error.fieldErrors)) {
    const field = FIELD_BY_PATH[path];
    if (field !== undefined) return { field, message };
  }
  if (error.status === RATE_LIMIT_STATUS) return { field: 'general', message: t('common.errors.tooManyAttempts') };
  return { field: 'general', message: error.message };
}

// "m***@g***.com": enough to recognise the address, not enough to read it.
export function maskEmail(email: string): string {
  const [local = '', domain = ''] = email.split('@');
  const [host = '', ...rest] = domain.split('.');
  return `${local.slice(0, 1)}***@${host.slice(0, 1)}***${rest.length > 0 ? `.${rest.join('.')}` : ''}`;
}
