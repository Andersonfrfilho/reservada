// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { GuestGoogleCalendar } from '../api/types';
import { t } from '../i18n/messages';

const JOB_KEYS: readonly string[] = ['setup', 'backfill', 'reconcile', 'other'];
const FAILURE_KEYS: readonly string[] = ['auth', 'rejected', 'exhausted', 'temporary', 'not_configured'];

// The API sends stable keys; an unknown key (older server) falls back to the text it sent.
export function jobLabelOf(key: string, fallback: string): string {
  return JOB_KEYS.includes(key) ? t(`account.googleCalendar.job.${key}`) : fallback;
}

export function failureTextOf(key: string, fallback: string): string {
  return FAILURE_KEYS.includes(key) ? t(`account.googleCalendar.failure.${key}`) : fallback;
}

export type GoogleCardState = 'disconnected' | 'preparing' | 'connected' | 'retrying' | 'failed' | 'reconnect';

// One state for the badge, by priority: a lost access beats failures, failures beat waiting, waiting beats "preparing".
export function googleCardStateOf(view: GuestGoogleCalendar): GoogleCardState {
  const { connection, queue, waiting } = view;
  if (connection === null) return 'disconnected';
  if (connection.status === 'needs_reconnect') return 'reconnect';
  if (queue.failed > 0) return 'failed';
  if (queue.retrying > 0 || waiting.length > 0) return 'retrying';
  if (!connection.hasCalendar || queue.pending > 0) return 'preparing';
  return 'connected';
}

// The screen only keeps asking the server while something is moving.
export function isGoogleCardBusy(view: GuestGoogleCalendar): boolean {
  const state = googleCardStateOf(view);
  return state === 'preparing' || state === 'retrying';
}

// "14:05", 24 hours, in the visitor's language and time zone.
export function formatClock(iso: string, locale: string, timeZone?: string): string {
  return new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', ...(timeZone ? { timeZone } : {}) }).format(new Date(iso));
}

export function formatMoment(iso: string, locale: string, timeZone?: string): string {
  return new Intl.DateTimeFormat(locale, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', ...(timeZone ? { timeZone } : {}) }).format(new Date(iso));
}

// Decided on the first render from GET /guests/me: without the feature the card is never mounted (no skeleton that vanishes).
export function isGoogleCardOffered(guest: { readonly googleCalendarAvailable?: boolean }): boolean {
  return guest.googleCalendarAvailable === true;
}
