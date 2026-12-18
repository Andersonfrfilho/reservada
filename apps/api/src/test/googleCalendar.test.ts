// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq, sql } from 'drizzle-orm';

import { database } from '@/infra/database/connection';
import { auditEvents, googleCalendarConnections, googleCalendarEvents, googleCalendarJobs } from '@/infra/database/schema';
import { GoogleCalendarError, createFakeGoogleCalendar } from '@/modules/googleCalendar/googleCalendar.port';

import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

setDefaultTimeout(90_000);

const google = createFakeGoogleCalendar();
let context: TestContext;
let token = '';

type View = {
  isAvailable: boolean;
  connection: null | { status: string; accountHint: string | null; hasCalendar: boolean; kinds: string[]; lastSyncedAt: string | null; problem: string | null };
  queue: { pending: number; retrying: number; failed: number };
  waiting: { id: string; attempts: number }[];
  failedJobs: { id: string; reason: string }[];
};

const view = async (): Promise<View> => dataOf<View>((await context.request({ method: 'GET', path: '/v1/me/google-calendar', token })).body);
const worker = () => context.application.googleCalendarWorker;
const eventsOf = () => [...google.calendars.values()].flatMap((events) => [...events.values()]);
const summaries = () => eventsOf().map((event) => event.summary).sort();

async function connect(code: string): Promise<string | null> {
  const started = dataOf<{ url: string }>((await context.request({ method: 'POST', path: '/v1/me/google-calendar/connect', token })).body);
  const state = new URL(started.url).searchParams.get('state') ?? '';
  const response = await context.request({ method: 'GET', path: `/v1/google-calendar/oauth/callback?code=${code}&state=${encodeURIComponent(state)}` });
  expect(response.status).toBe(302);
  return response.headers.get('location');
}

async function settleJobs(): Promise<void> {
  const deadline = Date.now() + 8_000;
  for (;;) {
    await worker().drain();
    const [pending] = await database.select({ value: sql<number>`count(*)::int` }).from(googleCalendarJobs).where(eq(googleCalendarJobs.status, 'pending'));
    if ((pending?.value ?? 0) === 0 || Date.now() > deadline) return;
    await database.execute(sql`UPDATE google_calendar_jobs SET next_attempt_at = now() WHERE status = 'pending'`);
  }
}

async function until(check: () => boolean | Promise<boolean>): Promise<void> {
  const deadline = Date.now() + 8_000;
  while (!(await check()) && Date.now() < deadline) {
    await Bun.sleep(100);
    await worker().drain();
  }
}

async function confirmedStay(): Promise<string> {
  const created = await context.request({ method: 'POST', path: '/v1/reservations', token, body: {
    kind: 'lodging', packageId: null, guestName: 'Hóspede Agenda Fictício', guestPhone: '(00) 90000-1234', guestEmail: null, checkIn: '2034-03-10', checkOut: '2034-03-12', adults: 2, children: 0, childrenAges: [], notes: 'observação privada',
  } });
  const id = dataOf<{ id: string }>(created.body).id;
  expect((await context.request({ method: 'POST', path: `/v1/reservations/${id}/status`, token, body: { status: 'confirmed', note: '' } })).status).toBe(200);
  return id;
}

beforeAll(async () => {
  context = await createTestContext({ googleCalendarPort: google });
  token = await context.loginAsOwner();
}, HOOK_TIMEOUT_MILLISECONDS);
afterAll(async () => context.stop());

describe('Google Agenda of the staff', () => {
  test('is needed to be logged in, and starts disconnected', async () => {
    expect((await context.request({ method: 'GET', path: '/v1/me/google-calendar' })).status).toBe(401);
    const initial = await view();
    expect(initial).toMatchObject({ isAvailable: true, connection: null });
  });

  test('a bad or missing state, or a refused code, never connects and always lands on the profile page', async () => {
    const bad = await context.request({ method: 'GET', path: '/v1/google-calendar/oauth/callback?code=ana&state=forged.value' });
    expect(bad.headers.get('location')).toEndWith('/painel/perfil?google=erro');
    expect(await connect('bad-code')).toEndWith('/painel/perfil?google=erro');
    expect((await context.request({ method: 'GET', path: '/v1/google-calendar/oauth/callback?error=access_denied&state=x' })).headers.get('location')).toEndWith('google=erro');
    expect(await database.select().from(googleCalendarConnections)).toHaveLength(0);
  });

  test('connecting seals the token, creates a dedicated calendar and turns every kind on', async () => {
    expect(await connect('ana')).toEndWith('/painel/perfil?google=ok');
    const [row] = await database.select().from(googleCalendarConnections);
    expect(row?.sealedRefreshToken).not.toContain('refresh-ana');
    await settleJobs();
    expect(google.calendars.size).toBe(1);
    const connected = await view();
    expect(connected.connection).toMatchObject({ status: 'connected', accountHint: 'a***@example.test', hasCalendar: true });
    expect(connected.connection?.kinds).toHaveLength(6);
    expect(JSON.stringify(connected)).not.toContain('refresh-ana');
    expect((await database.select().from(auditEvents).where(eq(auditEvents.action, 'google_calendar.connected')))).toHaveLength(1);
  });

  test('a confirmed stay becomes an arrival and a departure with the first name only, nothing private', async () => {
    const id = await confirmedStay();
    await until(() => eventsOf().length === 2);
    expect(summaries()).toEqual(['Chegada · Hóspede · 2 pessoas', 'Saída · Hóspede · 2 pessoas']);
    const sent = JSON.stringify(eventsOf());
    for (const secret of ['90000', 'Fictício', 'privada', 'Agenda Fictício']) expect(sent).not.toContain(secret);
    expect(sent).toContain('/painel/reservas?q=');
    const callsBefore = google.calls.length;
    await worker().enqueueForTenant({ tenantId: (await database.select().from(googleCalendarConnections))[0]?.tenantId ?? '', entityType: 'reservation', entityId: id });
    await settleJobs();
    expect(google.calls.length).toBe(callsBefore);
  });

  test('turning a kind off removes its events; the payload of every job holds ids only', async () => {
    const connection = (await view()).connection;
    const kinds = (connection?.kinds ?? []).filter((kind) => kind !== 'departures');
    expect((await context.request({ method: 'PUT', path: '/v1/me/google-calendar/kinds', token, body: { kinds } })).status).toBe(200);
    await settleJobs();
    expect(summaries()).toEqual(['Chegada · Hóspede · 2 pessoas']);
    const columns = Object.keys((await database.select().from(googleCalendarJobs).limit(1))[0] ?? { dedupeKey: 1 });
    expect(columns).not.toContain('payload');
  });

  test('a temporary failure waits and retries with the attempt count on screen, then succeeds', async () => {
    google.failure = { error: new GoogleCalendarError('temporary', 'down'), remaining: 1 };
    await confirmedStay();
    await until(async () => (await view()).waiting.length > 0);
    const waiting = await view();
    expect(waiting.queue.retrying).toBeGreaterThan(0);
    expect(waiting.waiting[0]?.attempts).toBe(1);
    await settleJobs();
    expect((await view()).queue).toMatchObject({ pending: 0, retrying: 0, failed: 0 });
  });

  test('a revoked grant asks to reconnect, keeps the failed items, and reconnecting resumes them', async () => {
    google.failure = { error: new GoogleCalendarError('auth', 'revoked'), remaining: 1 };
    await confirmedStay();
    await until(async () => (await view()).connection?.status === 'needs_reconnect');
    const broken = await view();
    expect(broken.connection?.problem).toContain('Conecte de novo');
    expect(broken.failedJobs.length).toBeGreaterThan(0);
    expect(broken.failedJobs[0]?.reason).toContain('Conecte de novo');
    const before = eventsOf().length;
    expect(await connect('ana')).toEndWith('google=ok');
    await settleJobs();
    expect((await view()).connection?.status).toBe('connected');
    expect(eventsOf().length).toBeGreaterThan(before);
  });

  test('reprocess puts a refused item back, audited, and an unknown item is a 404', async () => {
    google.failure = { error: new GoogleCalendarError('rejected', 'no'), remaining: 1 };
    await confirmedStay();
    await until(async () => (await view()).failedJobs.length > 0);
    const failed = (await view()).failedJobs[0];
    expect(failed?.reason).toContain('recusou este envio');
    const unknown = await context.request({ method: 'POST', path: '/v1/me/google-calendar/jobs/00000000-0000-4000-8000-000000000000/retry', token });
    expect(unknown.status).toBe(404);
    const done = await context.request({ method: 'POST', path: `/v1/me/google-calendar/jobs/${failed?.id}/retry`, token });
    expect(dataOf<{ retried: number }>(done.body).retried).toBe(1);
    await settleJobs();
    expect((await view()).failedJobs).toHaveLength(0);
    expect((await database.select().from(auditEvents).where(eq(auditEvents.action, 'google_calendar.reprocessed'))).length).toBe(1);
  });

  test('a calendar deleted on the Google side is created again and everything is sent again', async () => {
    google.calendars.clear();
    await confirmedStay();
    await until(async () => eventsOf().length > 0);
    expect(google.calendars.size).toBe(1);
    expect(eventsOf().length).toBeGreaterThan(0);
  });

  test('connecting another Google account starts clean and does not break on piled-up failed jobs', async () => {
    const [connection] = await database.select().from(googleCalendarConnections);
    const base = { tenantId: connection!.tenantId, connectionId: connection!.id, kind: 'entity', entityType: 'reservation', entityId: '11111111-1111-4111-8111-111111111111', dedupeKey: 'reservation:11111111-1111-4111-8111-111111111111', status: 'failed', lastError: 'rejected' };
    await database.insert(googleCalendarJobs).values([{ ...base }, { ...base }, { ...base, status: 'pending' }]);
    expect(await connect('bia')).toEndWith('google=ok');
    await settleJobs();
    // The first account's calendar stays on its own account (we cannot touch it); only the new one is ours now.
    expect(google.calendars.size).toBe(2);
    const after = await view();
    expect(after.connection?.accountHint).toContain('@');
    expect(after.connection?.hasCalendar).toBe(true);
    const stale = await database.select().from(googleCalendarJobs).where(eq(googleCalendarJobs.status, 'failed'));
    expect(stale.filter((job) => job.dedupeKey === base.dedupeKey).length).toBeLessThanOrEqual(1);
  });

  test('the daily safety net reconciles a connection whose time came', async () => {
    await database.execute(sql`UPDATE google_calendar_connections SET next_reconcile_at = now() - interval '1 minute'`);
    await worker().enqueueDueReconciles();
    const [pending] = await database.select({ value: sql<number>`count(*)::int` }).from(googleCalendarJobs).where(eq(googleCalendarJobs.status, 'pending'));
    expect(pending?.value).toBeGreaterThan(0);
    const [next] = await database.select({ due: sql<boolean>`next_reconcile_at > now()` }).from(googleCalendarConnections);
    expect(next?.due).toBe(true);
    await settleJobs();
  });

  test('disconnecting revokes the token, can remove the calendar and forgets everything', async () => {
    const response = await context.request({ method: 'DELETE', path: '/v1/me/google-calendar?removeCalendar=true', token });
    expect(response.status).toBe(204);
    expect(google.revoked.length).toBeGreaterThan(0);
    expect(google.calendars.size).toBe(1);
    expect(await database.select().from(googleCalendarConnections)).toHaveLength(0);
    expect(await database.select().from(googleCalendarEvents)).toHaveLength(0);
    expect(await database.select().from(googleCalendarJobs)).toHaveLength(0);
    expect((await view()).connection).toBeNull();
  });
});
