// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export const GUEST_JOB_KIND = { SETUP: 'setup', RECONCILE: 'reconcile', BACKFILL: 'backfill' } as const;
export type GuestGoogleJobKind = (typeof GUEST_JOB_KIND)[keyof typeof GUEST_JOB_KIND];

// The statuses that put an event in the guest's calendar; any other (cancelled, refused, expired) removes it.
export const GUEST_EVENT_STATUS = { PENDING: 'pending', AWAITING_PAYMENT: 'awaiting_payment', CONFIRMED: 'confirmed' } as const;
export const GUEST_EVENT_LIVE_STATUSES: readonly string[] = Object.values(GUEST_EVENT_STATUS);
export const GUEST_EVENT_KEY = 'reservation';
export const GUEST_AWAITING_PAYMENT_SUFFIX = ' (aguardando pagamento)';
export const GUEST_JOB_LABEL: Readonly<Record<string, string>> = { setup: 'Criar a agenda', backfill: 'Conferir todas as reservas', reconcile: 'Reserva' };
export const GUEST_ACCOUNT_PAGE_PATH = '/conta';
