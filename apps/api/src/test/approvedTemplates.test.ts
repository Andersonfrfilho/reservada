// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterEach, describe, expect, setSystemTime, test } from 'bun:test';

import { createApprovedTemplatesSource } from '@/modules/whatsapp/templates/approvedTemplates';

const START = new Date('2030-06-15T15:00:00Z');
const OK_BODY = { data: [{ name: 'lembrete', status: 'APPROVED', language: 'pt_BR', category: 'UTILITY' }] };

function sourceWith(fetcher: () => Promise<Response>) {
  return createApprovedTemplatesSource({ wabaId: 'waba', accessToken: 'token', apiVersion: 'v21.0', fetcher: fetcher as unknown as typeof fetch });
}

describe('approved templates: failed lookup is cached for a minute', () => {
  afterEach(() => setSystemTime());

  test('an outage is fetched once per minute, then retried and recovered', async () => {
    setSystemTime(START);
    let calls = 0;
    let isDown = true;
    const source = sourceWith(async () => {
      calls += 1;
      return isDown ? new Response('down', { status: 503 }) : Response.json(OK_BODY);
    });
    expect(await source.approvedNames()).toBeUndefined();
    expect(await source.approvedNames()).toBeUndefined();
    expect(await source.approvedLanguages('lembrete')).toBeUndefined();
    expect(calls).toBe(1);
    setSystemTime(new Date(START.getTime() + 61_000));
    isDown = false;
    expect([...((await source.approvedNames()) ?? [])]).toEqual(['lembrete']);
    expect(calls).toBe(2);
  });
});
