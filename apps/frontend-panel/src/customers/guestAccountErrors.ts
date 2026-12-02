// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { ApiError } from '@/api/http';

export type RecoveryProblem = { readonly field: 'email' | undefined; readonly message: string };

const EMAIL_USED_CODE = 'GUEST_EMAIL_ALREADY_USED';
const RATE_LIMITED_STATUS = 429;

// A 409 for a repeated e-mail belongs on the e-mail field; a 429 says how long to wait; anything else is shown as the server wrote it.
export function describeRecoveryError(error: unknown): RecoveryProblem {
  if (error instanceof ApiError && error.code === EMAIL_USED_CODE) return { field: 'email', message: 'Este e-mail já tem outra conta.' };
  if (error instanceof ApiError && error.status === RATE_LIMITED_STATUS) {
    const seconds = Number(error.details?.['retryAfterSeconds']);
    return { field: undefined, message: Number.isFinite(seconds) && seconds > 0 ? `Muitas tentativas. Tente de novo em ${Math.ceil(seconds / 60)} min.` : 'Muitas tentativas. Aguarde um pouco e tente de novo.' };
  }
  return { field: undefined, message: error instanceof Error ? error.message : 'Algo deu errado. Tente de novo.' };
}
