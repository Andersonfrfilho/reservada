// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { initBrowserErrorTracking, scrubBrowserEvent } from './errorTracking';

describe('browser error tracking', () => {
  test('without a DSN nothing is initialised', () => {
    const calls: unknown[] = [];
    const client = { init: (options: Record<string, unknown>) => void calls.push(options) };
    expect(initBrowserErrorTracking({ configuration: { dsn: null, environment: 'staging' }, client })).toBe(false);
    expect(initBrowserErrorTracking({ configuration: { dsn: '  ', environment: 'staging' }, client })).toBe(false);
    expect(calls).toHaveLength(0);
  });

  test('with a DSN it starts without PII, tracing or replay', () => {
    const calls: Record<string, unknown>[] = [];
    const client = { init: (options: Record<string, unknown>) => void calls.push(options) };
    expect(initBrowserErrorTracking({ configuration: { dsn: 'https://key@o1.ingest.us.sentry.io/2', environment: 'production' }, client })).toBe(true);
    expect(calls[0]).toMatchObject({ sendDefaultPii: false, tracesSampleRate: 0, replaysSessionSampleRate: 0, replaysOnErrorSampleRate: 0, environment: 'production' });
  });

  test('beforeSend drops user, cookies, headers, body and query strings', () => {
    const scrubbed = scrubBrowserEvent({
      user: { email: 'maria@example.com', ip_address: '1.2.3.4' },
      request: { url: 'https://site.test/reserva?phone=11999998888#x', cookies: { a: 'b' }, headers: { authorization: 'Bearer x' }, data: { name: 'Maria' }, query_string: 'phone=1' },
      message: 'failed for maria@example.com 11 99999-8888',
      exception: { values: [{ type: 'Error', value: 'bad maria@example.com' }] },
      breadcrumbs: [{ category: 'fetch', data: { url: '/v1/x?cpf=12345678901', status_code: 500, body: 'secret' } }],
    });
    expect(scrubbed['user']).toBeUndefined();
    expect(scrubbed['request']).toEqual({ url: 'https://site.test/reserva' });
    expect(scrubbed['message']).toBe('failed for [REDACTED] [REDACTED]');
    expect(JSON.stringify(scrubbed)).not.toContain('maria@example.com');
    expect(JSON.stringify(scrubbed)).not.toContain('secret');
    expect(JSON.stringify(scrubbed)).not.toContain('12345678901');
  });
});
