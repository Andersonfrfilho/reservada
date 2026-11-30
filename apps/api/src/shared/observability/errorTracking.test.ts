// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { AppError, DomainError } from '@/shared/errors/AppError';

import { createErrorTracker, scrubSentryEvent, type SentryClientPort } from './errorTracking';

function fakeClient(): SentryClientPort & { readonly initOptions: Record<string, unknown>[]; readonly captured: unknown[] } {
  const initOptions: Record<string, unknown>[] = [];
  const captured: unknown[] = [];
  return { initOptions, captured, init: (options) => void initOptions.push(options), captureException: (error) => void captured.push(error), flush: async () => true };
}

const configuration = { dsn: 'https://key@o1.ingest.us.sentry.io/2', environment: 'staging', release: 'abc123', role: 'worker' };

describe('server error tracking', () => {
  test('without a DSN it is disabled and never touches the SDK', () => {
    const client = fakeClient();
    const tracker = createErrorTracker({ client, configuration: { ...configuration, dsn: undefined } });
    tracker.captureException(new Error('boom'));
    expect(tracker.isEnabled).toBe(false);
    expect(client.initOptions).toHaveLength(0);
    expect(client.captured).toHaveLength(0);
  });

  test('with a DSN it starts without default PII and tags the role', () => {
    const client = fakeClient();
    const tracker = createErrorTracker({ client, configuration });
    expect(tracker.isEnabled).toBe(true);
    expect(client.initOptions[0]).toMatchObject({ sendDefaultPii: false, tracesSampleRate: 0, environment: 'staging', release: 'abc123', initialScope: { tags: { role: 'worker' } } });
  });

  test('unknown errors and 5xx are captured; domain errors (4xx) are not', () => {
    const client = fakeClient();
    const tracker = createErrorTracker({ client, configuration });
    const unknown = new Error('boom');
    const serverFailure = new AppError({ code: 'INTERNAL_ERROR', message: 'x', status: 502 });
    tracker.captureException(unknown);
    tracker.captureException(serverFailure);
    tracker.captureException(new DomainError({ code: 'NOT_FOUND', message: 'missing', status: 404 }));
    tracker.captureException(new AppError({ code: 'VALIDATION_FAILED', message: 'bad', status: 400 }));
    expect(client.captured).toEqual([unknown, serverFailure]);
  });

  test('beforeSend strips user, request body, cookies, headers, query string and personal data', () => {
    const scrubbed = scrubSentryEvent({
      user: { email: 'maria@example.com', ip_address: '1.2.3.4' },
      request: { url: 'https://api.test/v1/guests?phone=11999998888', method: 'POST', data: { name: 'Maria' }, cookies: { session: 'x' }, headers: { authorization: 'Bearer x' }, query_string: 'phone=1' },
      message: 'lookup failed for maria@example.com 11 99999-8888',
      exception: { values: [{ type: 'Error', value: 'Failed query: select 1\nparams: 11999998888,maria@example.com' }] },
      extra: { guestPhone: '5511999998888', note: 'ok' },
      breadcrumbs: [{ message: 'sent to maria@example.com', data: { body: 'secret text' } }],
    });
    expect(scrubbed['user']).toBeUndefined();
    expect(scrubbed['request']).toEqual({ url: 'https://api.test/v1/guests', method: 'POST' });
    const serialized = JSON.stringify(scrubbed);
    for (const leaked of ['maria@example.com', '11999998888', '5511999998888', 'secret text', 'Bearer x']) expect(serialized).not.toContain(leaked);
    expect(serialized).toContain('select 1');
  });
});
