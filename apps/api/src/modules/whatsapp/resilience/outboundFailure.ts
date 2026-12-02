// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { WindowExpiredError } from '@adatechnology/meta-whatsapp-contracts';
import { isTransientSendError } from '@adatechnology/meta-whatsapp-module';

import { OUTBOUND_FAILURE, type OutboundFailureCode } from './staffOutbound.constant';

export type SendFailure = { readonly isTemporary: boolean; readonly code: OutboundFailureCode };

const TEMPORARY_HTTP_CODE = /^(429|5\d\d)$/;
// Meta codes for "try again later": unknown/temporary, rate limits (app, account, pair).
const TEMPORARY_META_CODES = new Set(['1', '2', '4', '17', '32', '613', '80007', '130429', '131048', '131056']);
const WINDOW_EXPIRED_CODE = 'WHATSAPP_WINDOW_EXPIRED';
const TIMEOUT_CODE = 'WHATSAPP_TIMEOUT';
const REJECTION_ERROR_NAME = 'WhatsAppRejectionError';

function codeOf(error: unknown): string | undefined {
  const code = (error as { readonly code?: unknown } | null)?.code;
  return typeof code === 'string' ? code : undefined;
}

// A network failure or a "later" answer from Meta is retried; a refusal or the closed window is final; a timeout may have been delivered, so it is not repeated blindly.
export function classifySendError(error: unknown): SendFailure {
  const code = codeOf(error);
  if (error instanceof WindowExpiredError || code === WINDOW_EXPIRED_CODE) return { isTemporary: false, code: OUTBOUND_FAILURE.WINDOW_CLOSED };
  if (code === TIMEOUT_CODE) return { isTemporary: false, code: OUTBOUND_FAILURE.TIMEOUT };
  if (isTransientSendError(error)) return { isTemporary: true, code: OUTBOUND_FAILURE.EXHAUSTED };
  if (error instanceof Error && error.name === REJECTION_ERROR_NAME) {
    const isTemporary = code !== undefined && (TEMPORARY_HTTP_CODE.test(code) || TEMPORARY_META_CODES.has(code));
    return { isTemporary, code: isTemporary ? OUTBOUND_FAILURE.EXHAUSTED : OUTBOUND_FAILURE.REJECTED };
  }
  return { isTemporary: true, code: OUTBOUND_FAILURE.EXHAUSTED };
}

export function backoffSeconds(params: { readonly attempts: number; readonly baseSeconds: number; readonly capSeconds: number }): number {
  return Math.min(params.capSeconds, params.baseSeconds * 2 ** Math.max(0, params.attempts - 1));
}
