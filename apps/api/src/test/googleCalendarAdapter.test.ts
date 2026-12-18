// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { GoogleCalendarError } from '@/modules/googleCalendar/googleCalendar.port';
import { classifyGoogleFailure, createGoogleCalendarAdapter, type GoogleFetch } from '@/modules/googleCalendar/googleCalendarGoogle.adapter';

type Seen = { url: string; method: string; body: string };

function adapterWith(answer: (seen: Seen) => Response): { adapter: ReturnType<typeof createGoogleCalendarAdapter>; seen: Seen[] } {
  const seen: Seen[] = [];
  const fake: GoogleFetch = async (url, init) => {
    const entry = { url, method: init.method ?? 'GET', body: String(init.body ?? '') };
    seen.push(entry);
    if (url.endsWith('/token')) return Response.json({ access_token: 'access-1', expires_in: 3600 });
    return answer(entry);
  };
  return { adapter: createGoogleCalendarAdapter({ clientId: 'client-id', clientSecret: 'client-secret', fetch: fake }), seen };
}

const EVENT = { summary: 'Chegada · Ana', description: 'x', start: { date: '2032-03-12' }, end: { date: '2032-03-13' } };

describe('classifyGoogleFailure', () => {
  test('a gone grant and a 401 stop the job; limits and outages retry; the rest is a refusal', () => {
    expect(classifyGoogleFailure({ status: 400, body: '{"error":"invalid_grant"}' }).code).toBe('auth');
    expect(classifyGoogleFailure({ status: 401, body: '' }).code).toBe('auth');
    expect(classifyGoogleFailure({ status: 429, body: '' }).code).toBe('temporary');
    expect(classifyGoogleFailure({ status: 503, body: '<html>' }).code).toBe('temporary');
    expect(classifyGoogleFailure({ status: 403, body: '{"error":{"errors":[{"reason":"rateLimitExceeded"}]}}' }).code).toBe('temporary');
    expect(classifyGoogleFailure({ status: 403, body: '{"error":{"errors":[{"reason":"forbidden"}]}}' }).code).toBe('rejected');
    expect(classifyGoogleFailure({ status: 400, body: '{"error":{"errors":[{"reason":"invalid"}]}}' }).code).toBe('rejected');
  });
});

describe('google adapter', () => {
  test('the consent URL asks for the narrow scope, offline access and carries the state', () => {
    const { adapter } = adapterWith(() => new Response('{}'));
    const url = new URL(adapter.buildAuthUrl({ state: 'signed.state', redirectUri: 'https://painel.exemplo.test/v1/google-calendar/oauth/callback' }));
    expect(url.searchParams.get('scope')).toContain('calendar.app.created');
    expect(url.searchParams.get('scope')).not.toContain('auth/calendar ');
    expect(url.searchParams.get('access_type')).toBe('offline');
    expect(url.searchParams.get('state')).toBe('signed.state');
  });

  test('upsert updates, creates with the derived id when missing, and revives a deleted id', async () => {
    const created = adapterWith((seen) => (seen.method === 'PUT' ? new Response('{}', { status: 404 }) : Response.json({})));
    await created.adapter.upsertEvent({ refreshToken: 'r', calendarId: 'cal@x', eventId: 'abc123', event: EVENT });
    expect(created.seen.filter((entry) => !entry.url.endsWith('/token')).map((entry) => entry.method)).toEqual(['PUT', 'POST']);
    expect(JSON.parse(created.seen[2]?.body ?? '{}')).toMatchObject({ id: 'abc123', summary: 'Chegada · Ana' });

    let puts = 0;
    const revived = adapterWith((seen) => {
      if (seen.method === 'PUT') { puts += 1; return puts === 1 ? new Response('{}', { status: 404 }) : Response.json({}); }
      return new Response('{}', { status: 409 });
    });
    await revived.adapter.upsertEvent({ refreshToken: 'r', calendarId: 'cal', eventId: 'abc123', event: EVENT });
    expect(revived.seen.filter((entry) => !entry.url.endsWith('/token')).map((entry) => entry.method)).toEqual(['PUT', 'POST', 'PUT']);
  });

  test('deleting an event that is already gone is fine; a revoked grant surfaces as auth', async () => {
    const gone = adapterWith(() => new Response('{}', { status: 410 }));
    await gone.adapter.deleteEvent({ refreshToken: 'r', calendarId: 'cal', eventId: 'abc' });
    const failing = createGoogleCalendarAdapter({ clientId: 'a', clientSecret: 'b', fetch: async () => new Response('{"error":"invalid_grant"}', { status: 400 }) });
    await expect(failing.createCalendar({ refreshToken: 'r', name: 'n', timeZone: 'America/Sao_Paulo' })).rejects.toMatchObject({ code: 'auth' } satisfies Partial<GoogleCalendarError>);
  });

  test('a network failure is temporary and the access token is reused until it expires', async () => {
    const down = createGoogleCalendarAdapter({ clientId: 'a', clientSecret: 'b', fetch: async () => { throw new Error('boom'); } });
    await expect(down.deleteCalendar({ refreshToken: 'r', calendarId: 'c' })).rejects.toMatchObject({ code: 'temporary' });
    const { adapter, seen } = adapterWith(() => Response.json({}));
    await adapter.deleteEvent({ refreshToken: 'r', calendarId: 'c', eventId: 'e1' });
    await adapter.deleteEvent({ refreshToken: 'r', calendarId: 'c', eventId: 'e2' });
    expect(seen.filter((entry) => entry.url.endsWith('/token'))).toHaveLength(1);
  });
});
