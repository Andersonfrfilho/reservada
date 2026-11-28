// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { request, requestPaged } from './http';
import type { Pagination } from './types';

export type MessageStatus = 'queued' | 'sent' | 'delivered' | 'failed' | 'skipped';

export type MessageHistoryItem = {
  readonly id: string;
  readonly channel: 'email' | 'whatsapp';
  readonly targetMasked: string | null;
  readonly templateKey: string;
  readonly templateLabel: string;
  readonly status: MessageStatus;
  readonly statusLabel: string;
  readonly reason: string | null;
  readonly retry: { readonly nextAttempt: number; readonly maximumAttempts: number; readonly nextAttemptAt: string | null } | null;
  readonly createdAt: string;
  readonly isTestCapture: boolean;
  readonly capturedMailId: string | null;
  readonly isResend: boolean;
  readonly canResend: boolean;
};

export type ResendResult = { readonly resent: number; readonly skipped: readonly { readonly id: string; readonly reason: string }[] };

export type CapturedMail = { readonly id: string; readonly toMasked: string; readonly subject: string; readonly previewUrl: string; readonly text: string; readonly createdAt: string };

export function listMessageHistory(query: Readonly<Record<string, string | number | undefined>>): Promise<{ data: MessageHistoryItem[]; pagination: Pagination }> {
  return requestPaged('/message-history', query);
}

export function resendMessages(ids: readonly string[]): Promise<ResendResult> {
  return request<ResendResult>('/message-history/resend', { method: 'POST', body: { ids } });
}

export function getCapturedMail(id: string): Promise<CapturedMail> {
  return request<CapturedMail>(`/email-outbox/${id}`);
}

export function requestStaffPasswordReset(email: string): Promise<void> {
  return request<void>('/auth/password-reset/request', { method: 'POST', body: { email }, isAuthless: true });
}

export function confirmStaffPasswordReset(params: { readonly token: string; readonly password: string }): Promise<void> {
  return request<void>('/auth/password-reset/confirm', { method: 'POST', body: params, isAuthless: true });
}

export function getEmailMode(): Promise<{ readonly isTestMode: boolean }> {
  return request<{ readonly isTestMode: boolean }>('/email-outbox', { query: { perPage: 1 } });
}
