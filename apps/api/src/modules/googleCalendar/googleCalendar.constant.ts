// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Event kinds each person turns on or off (spec 010).
export const GOOGLE_CALENDAR_KIND = {
  ARRIVALS: 'arrivals', DEPARTURES: 'departures', TABLES: 'tables', ORDERS: 'orders', VISITS: 'visits', BIRTHDAYS: 'birthdays',
} as const;
export type GoogleCalendarKind = (typeof GOOGLE_CALENDAR_KIND)[keyof typeof GOOGLE_CALENDAR_KIND];
export const GOOGLE_CALENDAR_KINDS: readonly GoogleCalendarKind[] = Object.values(GOOGLE_CALENDAR_KIND);
export const GOOGLE_CALENDAR_KIND_LABEL: Readonly<Record<GoogleCalendarKind, string>> = {
  arrivals: 'Chegadas', departures: 'Saídas', tables: 'Reservas de mesa', orders: 'Pedidos de pratos', visits: 'Visitas ao espaço', birthdays: 'Aniversários e surpresas',
};

export const GOOGLE_CONNECTION_STATUS = { CONNECTED: 'connected', NEEDS_RECONNECT: 'needs_reconnect' } as const;
export type GoogleConnectionStatus = (typeof GOOGLE_CONNECTION_STATUS)[keyof typeof GOOGLE_CONNECTION_STATUS];

export const GOOGLE_JOB_KIND = { SETUP: 'setup', BACKFILL: 'backfill', ENTITY: 'entity' } as const;
export type GoogleJobKind = (typeof GOOGLE_JOB_KIND)[keyof typeof GOOGLE_JOB_KIND];
export const GOOGLE_ENTITY = { RESERVATION: 'reservation', ORDER: 'order', VISIT: 'visit' } as const;
export type GoogleEntityType = (typeof GOOGLE_ENTITY)[keyof typeof GOOGLE_ENTITY];
export const GOOGLE_JOB_STATUS = { PENDING: 'pending', SENDING: 'sending', FAILED: 'failed' } as const;

// Codes kept on the job; the screen turns them into plain Portuguese (`describeGoogleFailure`).
export const GOOGLE_FAILURE = { AUTH: 'auth', REJECTED: 'rejected', EXHAUSTED: 'exhausted', TEMPORARY: 'temporary', NOT_CONFIGURED: 'not_configured' } as const;
export type GoogleFailureCode = (typeof GOOGLE_FAILURE)[keyof typeof GOOGLE_FAILURE];
export const GOOGLE_FAILURE_TEXT: Readonly<Record<GoogleFailureCode, string>> = {
  auth: 'O Google recusou o acesso (conexão expirada ou revogada). Conecte de novo.',
  rejected: 'O Google recusou este envio. Reprocessar costuma resolver se o dado mudou.',
  exhausted: 'O Google não respondeu depois de várias tentativas.',
  temporary: 'O Google ficou fora do ar; nova tentativa automática em breve.',
  not_configured: 'A integração com o Google está desligada neste ambiente.',
};

export const GOOGLE_MAXIMUM_ATTEMPTS = 6;
export const GOOGLE_BACKOFF_BASE_SECONDS = 30;
export const GOOGLE_BACKOFF_CAP_SECONDS = 30 * 60;
export const GOOGLE_LEASE_SECONDS = 120;
export const GOOGLE_IDLE_WAIT_MS = 5_000;
export const GOOGLE_STATE_CONTEXT = 'google-calendar-oauth';
export const GOOGLE_STATE_LIFETIME_MS = 10 * 60_000;
export const GOOGLE_EVENT_DURATION_MINUTES = 60;
export const GOOGLE_FAILED_LIST_LIMIT = 20;
export const GOOGLE_VAULT_AAD_PREFIX = 'google-calendar-refresh-token:';
export const GOOGLE_SCOPES = ['https://www.googleapis.com/auth/calendar.app.created', 'openid', 'email'] as const;
export const GOOGLE_CALENDAR_NAME_PREFIX = 'Reservas — ';
