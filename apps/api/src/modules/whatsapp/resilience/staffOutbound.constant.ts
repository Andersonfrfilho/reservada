// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export const OUTBOUND_KIND = { TEXT: 'text', TEMPLATE: 'template' } as const;
export type OutboundKind = (typeof OUTBOUND_KIND)[keyof typeof OUTBOUND_KIND];

export const OUTBOUND_STATUS = { PENDING: 'pending', SENT: 'sent', FAILED: 'failed' } as const;
export type OutboundStatus = (typeof OUTBOUND_STATUS)[keyof typeof OUTBOUND_STATUS];

// What the panel shows: a job that is not sent yet is queued (waiting, being sent or waiting for another try) or failed.
export const OUTBOUND_STATE = { PENDING: 'pending', SENDING: 'sending', RETRYING: 'retrying', FAILED: 'failed' } as const;
export type OutboundState = (typeof OUTBOUND_STATE)[keyof typeof OUTBOUND_STATE];

export const OUTBOUND_FAILURE = {
  WINDOW_CLOSED: 'window_closed',
  REJECTED: 'rejected',
  TIMEOUT: 'timeout',
  EXHAUSTED: 'exhausted',
  SESSION_MISSING: 'session_missing',
} as const;
export type OutboundFailureCode = (typeof OUTBOUND_FAILURE)[keyof typeof OUTBOUND_FAILURE];

export const OUTBOUND_MAXIMUM_ATTEMPTS = 6;
export const OUTBOUND_BACKOFF_BASE_SECONDS = 10;
export const OUTBOUND_BACKOFF_CAP_SECONDS = 15 * 60;
export const OUTBOUND_LEASE_SECONDS = 60;
export const OUTBOUND_IDLE_WAIT_MS = 1_000;
export const OUTBOUND_VIEW_LIMIT = 50;
export const OUTBOUND_FAILED_NOTICE_TITLE = 'Resposta não enviada';
export const GUEST_TEMPLATE_FAILED_NOTICE_TITLE = 'Resumo do pedido não enviado';
export const GUEST_TEMPLATE_FAILED_NOTICE_MESSAGE = 'O resumo do pedido do site não chegou ao hóspede pelo WhatsApp. Abra a reserva e fale com ele.';
export const OUTBOUND_FAILED_NOTICE_MESSAGE = 'Uma resposta escrita no painel não chegou ao cliente. Abra a conversa e use "Reenviar".';

// Plain pt-BR for the team, never the provider's text.
export const OUTBOUND_FAILURE_TEXT: Readonly<Record<OutboundFailureCode, string>> = {
  window_closed: 'Já passaram 24 h da última mensagem do cliente; só dá para escrever com um modelo aprovado.',
  rejected: 'O WhatsApp recusou a mensagem.',
  timeout: 'O WhatsApp demorou a responder e a mensagem pode ter sido entregue. Confira a conversa antes de reenviar.',
  exhausted: 'O WhatsApp não respondeu depois de várias tentativas.',
  session_missing: 'A conversa não existe mais.',
};
