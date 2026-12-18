// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import type { GuestGoogleCalendar } from '../api/types';

import { failureTextOf, formatClock, googleCardStateOf, isGoogleCardBusy, isGoogleCardOffered, jobLabelOf } from './googleCalendarCard';

const QUEUE = { pending: 0, retrying: 0, failed: 0, nextAttemptAt: null };
const CONNECTION = { status: 'connected', accountHint: 'a***@e***.com', hasCalendar: true, lastSyncedAt: null, problem: null };
const view = (overrides: Partial<GuestGoogleCalendar> = {}): GuestGoogleCalendar => ({ isAvailable: true, connection: CONNECTION, queue: QUEUE, waiting: [], failedJobs: [], ...overrides });

describe('googleCardStateOf', () => {
  test('no connection is disconnected', () => expect(googleCardStateOf(view({ connection: null }))).toBe('disconnected'));
  test('a lost access wins over everything', () => {
    expect(googleCardStateOf(view({ connection: { ...CONNECTION, status: 'needs_reconnect' }, queue: { ...QUEUE, failed: 2 } }))).toBe('reconnect');
  });
  test('failures beat waiting', () => expect(googleCardStateOf(view({ queue: { ...QUEUE, failed: 1, retrying: 1 } }))).toBe('failed'));
  test('waiting for another attempt', () => {
    expect(googleCardStateOf(view({ queue: { ...QUEUE, retrying: 1 }, waiting: [{ id: 'a', what: 'x', whatKey: 'reconcile', attempts: 1, maximumAttempts: 6, nextAttemptAt: '2026-12-18T10:00:00Z' }] }))).toBe('retrying');
  });
  test('calendar not created yet or jobs pending is preparing', () => {
    expect(googleCardStateOf(view({ connection: { ...CONNECTION, hasCalendar: false } }))).toBe('preparing');
    expect(googleCardStateOf(view({ queue: { ...QUEUE, pending: 3 } }))).toBe('preparing');
  });
  test('quiet connection is connected', () => expect(googleCardStateOf(view())).toBe('connected'));
});

describe('isGoogleCardBusy', () => {
  test('polls only while preparing or retrying', () => {
    expect(isGoogleCardBusy(view({ queue: { ...QUEUE, pending: 1 } }))).toBe(true);
    expect(isGoogleCardBusy(view())).toBe(false);
    expect(isGoogleCardBusy(view({ connection: null }))).toBe(false);
  });
});

describe('formatClock', () => {
  test('24-hour clock in the given zone', () => {
    expect(formatClock('2026-12-18T17:05:00Z', 'pt-BR', 'America/Sao_Paulo')).toBe('14:05');
    expect(formatClock('2026-12-18T00:05:00Z', 'en', 'UTC')).toBe('00:05');
  });
});

describe('isGoogleCardOffered', () => {
  test('only an explicit true from the API mounts the card', () => {
    expect(isGoogleCardOffered({ googleCalendarAvailable: true })).toBe(true);
    expect(isGoogleCardOffered({ googleCalendarAvailable: false })).toBe(false);
    expect(isGoogleCardOffered({})).toBe(false);
  });
});

describe('textos do servidor por chave', () => {
  test('chave conhecida vem do idioma do site; desconhecida cai no texto do servidor', () => {
    expect(jobLabelOf('backfill', 'x')).not.toBe('x');
    expect(jobLabelOf('backfill', 'x')).not.toContain('account.googleCalendar');
    expect(failureTextOf('exhausted', 'y')).not.toBe('y');
    expect(failureTextOf('nova', 'y')).toBe('y');
  });
});
