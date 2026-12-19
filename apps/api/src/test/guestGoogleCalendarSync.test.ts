// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { and, eq, sql } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { auditEvents, emailOutbox, guestAccounts, guestGoogleConnections, guestGoogleEvents, guestGoogleJobs, reservations } from '@/infra/database/schema';
import { GoogleCalendarError, createFakeGoogleCalendar } from '@/modules/googleCalendar/googleCalendar.port';

import { buildValidCpf } from './cpfFixture';
import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, signUpGuest, type TestContext } from './testApplication';

setDefaultTimeout(90_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const PATH = `/v1/public/${SLUG}/guests/me/google-calendar`;
const PRIVATE_NOTE = 'observação privada da hóspede';
const PRIVATE_PHONE = '(00) 90000-1234';
const google = createFakeGoogleCalendar();
let context: TestContext;
let owner = '';
let counter = 0;

type Guest = { readonly cookie: string; readonly id: string; readonly ip: string };
type View = {
  connection: null | { status: string; hasCalendar: boolean; problem: string | null };
  queue: { pending: number; retrying: number; failed: number; nextAttemptAt: string | null };
  waiting: { id: string; whatKey: string; attempts: number; maximumAttempts: number; nextAttemptAt: string }[];
  failedJobs: { id: string; reason: string; reasonKey: string; whatKey: string }[];
};

const worker = () => context.application.guestGoogleCalendarWorker;
const eventsOf = () => [...google.calendars.values()].flatMap((events) => [...events.values()]);

async function newGuest(): Promise<Guest> {
  counter += 1;
  const phone = `(00) 95444-${String(2000 + counter)}`;
  const ip = `guest-google-sync-${counter}`;
  const cookie = await signUpGuest({ context, slug: SLUG, phone, cpf: buildValidCpf(8400 + counter), ip, name: `Hospede Sync ${String(counter)}` });
  const [row] = await database.select().from(guestAccounts).where(eq(guestAccounts.email, `hospede${phone.replace(/\D/g, '')}@exemplo.test`));
  return { cookie, id: row?.id ?? '', ip };
}

const call = (guest: Guest, method: string, suffix = '') => context.request({ method, path: `${PATH}${suffix}`, ip: guest.ip, headers: { cookie: guest.cookie } });
const viewOf = async (guest: Guest) => dataOf<View>((await call(guest, 'GET')).body);
const rowOf = async (guest: Guest) => (await database.select().from(guestGoogleConnections).where(eq(guestGoogleConnections.guestAccountId, guest.id)))[0];
const setSwitch = async (isEnabled: boolean) => context.request({ method: 'PUT', path: '/v1/company/guest-google-calendar', token: owner, body: { isEnabled } });

async function connect(guest: Guest, code: string): Promise<void> {
  const started = dataOf<{ url: string }>((await call(guest, 'POST')).body);
  const state = new URL(started.url).searchParams.get('state') ?? '';
  const response = await context.request({ method: 'GET', path: `/v1/google-calendar/oauth/callback?code=${code}&state=${encodeURIComponent(state)}`, ip: `callback-${crypto.randomUUID()}` });
  expect(response.headers.get('location')).toEndWith('/conta?google=ok');
}

// Runs every job that is due, pulling retries forward so the test never waits for a real backoff.
async function settle(): Promise<void> {
  const deadline = Date.now() + 10_000;
  for (;;) {
    await worker().drain();
    const [pending] = await database.select({ value: sql<number>`count(*)::int` }).from(guestGoogleJobs).where(eq(guestGoogleJobs.status, 'pending'));
    if ((pending?.value ?? 0) === 0 || Date.now() > deadline) return;
    await database.execute(sql`UPDATE guest_google_jobs SET next_attempt_at = now() WHERE status = 'pending'`);
  }
}

// A stay made by the team, then tied to the guest's account (the way a claimed or site reservation is).
async function stayOf(guest: Guest | undefined, checkIn = '2035-03-10', checkOut = '2035-03-12'): Promise<string> {
  const created = await context.request({ method: 'POST', path: '/v1/reservations', token: owner, body: {
    kind: 'lodging', packageId: null, guestName: 'Hóspede Sobrenome Fictício', guestPhone: PRIVATE_PHONE, guestEmail: null, checkIn, checkOut, adults: 2, children: 0, childrenAges: [], notes: PRIVATE_NOTE,
  } });
  const id = dataOf<{ id: string }>(created.body).id;
  if (guest) await database.update(reservations).set({ guestAccountId: guest.id }).where(eq(reservations.id, id));
  return id;
}

// The publish hook queues its job without waiting for the request: wait until it shows (or the guest has no connection to queue for).
async function confirm(id: string): Promise<void> {
  expect((await context.request({ method: 'POST', path: `/v1/reservations/${id}/status`, token: owner, body: { status: 'confirmed', note: '' } })).status).toBe(200);
  const [reservation] = await database.select({ guestAccountId: reservations.guestAccountId }).from(reservations).where(eq(reservations.id, id));
  const [connection] = reservation?.guestAccountId ? await database.select({ id: guestGoogleConnections.id }).from(guestGoogleConnections).where(eq(guestGoogleConnections.guestAccountId, reservation.guestAccountId)) : [];
  const deadline = Date.now() + 3_000;
  while (connection && Date.now() < deadline && (await database.select().from(guestGoogleJobs).where(eq(guestGoogleJobs.reservationId, id))).length === 0) await Bun.sleep(50);
}
const closeAs = async (id: string, status: string) => { await database.update(reservations).set({ status }).where(eq(reservations.id, id)); await worker().enqueueForReservation({ tenantId: (await tenantIdOf(id)), reservationId: id }); };
const tenantIdOf = async (id: string) => (await database.select({ tenantId: reservations.tenantId }).from(reservations).where(eq(reservations.id, id)))[0]?.tenantId ?? '';

beforeAll(async () => {
  context = await createTestContext({ googleCalendarPort: google });
  owner = await context.loginAsOwner();
  expect((await setSwitch(true)).status).toBe(200);
}, HOOK_TIMEOUT_MILLISECONDS);
afterAll(async () => context.stop());

describe('Google Agenda do hóspede (eventos e fila)', () => {
  test('conectar cria a agenda dedicada e envia só o que é do hóspede, sem nenhum dado proibido', async () => {
    const guest = await newGuest();
    const reservationId = await stayOf(guest);
    await confirm(reservationId);
    await connect(guest, 'ana-sync');
    await settle();
    const connection = await rowOf(guest);
    expect(connection?.calendarId).toBeTruthy();
    expect(eventsOf().filter((event) => event.description.includes('Código')).length).toBeGreaterThanOrEqual(1);
    const [reservation] = await database.select().from(reservations).where(eq(reservations.id, reservationId));
    const event = [...(google.calendars.get(connection?.calendarId ?? '')?.values() ?? [])][0];
    expect(event?.summary).toStartWith('Hospedagem');
    expect(event?.summary).not.toContain('aguardando');
    expect(event?.description).toContain(`Código: ${reservation?.code}`);
    expect(event?.description).toContain(`/conta?reserva=${reservation?.code}`);
    const body = JSON.stringify(event);
    for (const forbidden of [PRIVATE_NOTE, PRIVATE_PHONE, '90000-1234', 'Sobrenome', '@exemplo.test', 'R$']) expect(body).not.toContain(forbidden);
    expect(body).not.toMatch(/\d{3}\.?\d{3}\.?\d{3}-?\d{2}/);
    const view = await viewOf(guest);
    expect(view.queue).toMatchObject({ pending: 0, retrying: 0, failed: 0 });
  });

  test('aguardando pagamento entra com a marca, confirmar atualiza o MESMO evento e trocar a data o move', async () => {
    const guest = await newGuest();
    await connect(guest, 'bia-sync');
    await settle();
    const reservationId = await stayOf(guest);
    await database.update(reservations).set({ status: 'awaiting_payment', holdExpiresAt: new Date(Date.now() + 3_600_000) }).where(eq(reservations.id, reservationId));
    await worker().enqueueForReservation({ tenantId: await tenantIdOf(reservationId), reservationId });
    await settle();
    const calendar = google.calendars.get((await rowOf(guest))?.calendarId ?? '');
    expect([...(calendar?.values() ?? [])].map((event) => event.summary)).toEqual([expect.stringContaining('(aguardando pagamento)')]);
    await confirm(reservationId);
    await settle();
    expect(calendar?.size).toBe(1);
    expect([...(calendar?.values() ?? [])][0]?.summary).not.toContain('aguardando');
    await database.update(reservations).set({ checkIn: '2035-04-02', checkOut: '2035-04-04' }).where(eq(reservations.id, reservationId));
    await worker().enqueueForReservation({ tenantId: await tenantIdOf(reservationId), reservationId });
    await settle();
    expect(calendar?.size).toBe(1);
    expect(JSON.stringify([...(calendar?.values() ?? [])][0]?.start)).toContain('2035-04-02');
  });

  test('cancelar e expirar apagam o evento', async () => {
    const guest = await newGuest();
    await connect(guest, 'caio-sync');
    const cancelled = await stayOf(guest, '2035-05-02', '2035-05-04');
    const expired = await stayOf(guest, '2035-06-02', '2035-06-04');
    await confirm(cancelled);
    await confirm(expired);
    await settle();
    const calendar = google.calendars.get((await rowOf(guest))?.calendarId ?? '');
    expect(calendar?.size).toBe(2);
    await closeAs(cancelled, 'cancelled');
    await settle();
    expect(calendar?.size).toBe(1);
    await closeAs(expired, 'expired');
    await settle();
    expect(calendar?.size).toBe(0);
    expect((await database.select().from(guestGoogleEvents).where(eq(guestGoogleEvents.connectionId, (await rowOf(guest))?.id ?? ''))).length).toBe(0);
  });

  test('repetir o job não duplica: mesmo id, uma única chamada ao Google com o mesmo conteúdo', async () => {
    const guest = await newGuest();
    await connect(guest, 'duda-sync');
    const reservationId = await stayOf(guest, '2035-07-02', '2035-07-04');
    await confirm(reservationId);
    await settle();
    const before = google.calls.filter((entry) => entry.startsWith('upsert:')).length;
    for (let run = 0; run < 3; run += 1) {
      await worker().enqueueForReservation({ tenantId: await tenantIdOf(reservationId), reservationId });
      await settle();
    }
    expect(google.calls.filter((entry) => entry.startsWith('upsert:')).length).toBe(before);
    expect((await database.select().from(guestGoogleEvents).where(eq(guestGoogleEvents.reservationId, reservationId))).length).toBe(1);
  });

  test('a reserva de outro hóspede nunca entra, nem forçando o job', async () => {
    const [mine, other] = [await newGuest(), await newGuest()];
    await connect(mine, 'eva-sync');
    await settle();
    const foreign = await stayOf(other, '2035-08-02', '2035-08-04');
    await confirm(foreign);
    const connection = await rowOf(mine);
    if (!connection) throw new Error('connection expected');
    await worker().enqueue({ tenantId: connection.tenantId, connection, kind: 'reconcile', reservationId: foreign });
    await settle();
    expect(google.calendars.get(connection.calendarId ?? '')?.size).toBe(0);
    expect((await database.select().from(guestGoogleEvents).where(eq(guestGoogleEvents.reservationId, foreign))).length).toBe(0);
    const unlinked = await stayOf(undefined, '2035-08-10', '2035-08-12');
    await confirm(unlinked);
    await settle();
    expect(google.calendars.get(connection.calendarId ?? '')?.size).toBe(0);
  });
});

describe('Google Agenda do hóspede (falhas e recuperação)', () => {
  test('token revogado: precisa reconectar, avisa o hóspede UMA vez por e-mail e reconectar devolve a fila', async () => {
    const guest = await newGuest();
    await connect(guest, 'fabi-sync');
    await settle();
    const reservationId = await stayOf(guest, '2035-09-02', '2035-09-04');
    google.failure = { error: new GoogleCalendarError('auth', 'revoked'), remaining: 50 };
    await confirm(reservationId);
    const second = await stayOf(guest, '2035-09-10', '2035-09-12');
    await confirm(second);
    await settle();
    google.failure = undefined;
    const view = await viewOf(guest);
    expect(view.connection).toMatchObject({ status: 'needs_reconnect' });
    expect(view.connection?.problem).toContain('Conecte de novo');
    expect(view.queue.failed).toBeGreaterThanOrEqual(1);
    const deadline = Date.now() + 10_000;
    const notices = async () => (await database.select().from(emailOutbox)).filter((mail) => mail.subject.includes('Reconecte') && mail.textBody.includes('Hospede'));
    while ((await notices()).length === 0 && Date.now() < deadline) await Bun.sleep(200);
    const mails = await notices();
    expect(mails.length).toBe(1);
    expect(mails[0]?.html).not.toContain('refresh-');
    await connect(guest, 'fabi-sync');
    await settle();
    expect((await viewOf(guest)).connection).toMatchObject({ status: 'connected' });
    expect(google.calendars.get((await rowOf(guest))?.calendarId ?? '')?.size).toBe(2);
    expect((await notices()).length).toBe(1);
  });

  test('agenda apagada no Google: cria outra e reenvia tudo', async () => {
    const guest = await newGuest();
    await connect(guest, 'gabi-sync');
    const reservationId = await stayOf(guest, '2035-10-02', '2035-10-04');
    await confirm(reservationId);
    await settle();
    const first = (await rowOf(guest))?.calendarId ?? '';
    google.calendars.delete(first);
    await database.update(reservations).set({ guests: 3, adults: 3 }).where(eq(reservations.id, reservationId));
    await worker().enqueueForReservation({ tenantId: await tenantIdOf(reservationId), reservationId });
    await settle();
    const second = (await rowOf(guest))?.calendarId ?? '';
    expect(second).not.toBe(first);
    expect(google.calendars.get(second)?.size).toBe(1);
    expect([...(google.calendars.get(second)?.values() ?? [])][0]?.description).toContain('3 pessoas');
  });

  test('o status mostra "tentativa N de 6" e a próxima, esgota com motivo em português e "Reprocessar" recupera, auditado', async () => {
    const guest = await newGuest();
    await connect(guest, 'hugo-sync');
    await settle();
    const reservationId = await stayOf(guest, '2035-11-02', '2035-11-04');
    google.failure = { error: new GoogleCalendarError('temporary', 'down'), remaining: 100 };
    await confirm(reservationId);
    await worker().processNext();
    const waiting = await viewOf(guest);
    expect(waiting.waiting[0]).toMatchObject({ attempts: 1, maximumAttempts: 6, whatKey: 'reconcile' });
    expect(Date.parse(waiting.waiting[0]?.nextAttemptAt ?? '')).toBeGreaterThan(Date.now());
    expect(waiting.queue.retrying).toBe(1);
    await settle();
    const failed = await viewOf(guest);
    expect(failed.queue.failed).toBe(1);
    expect(failed.failedJobs[0]?.reason).toBe('O Google não respondeu depois de várias tentativas.');
    expect(failed.failedJobs[0]?.reasonKey).toBe('exhausted');
    expect(failed.failedJobs[0]?.whatKey).toBe('reconcile');
    expect(JSON.stringify(failed)).not.toContain('refresh-');
    google.failure = undefined;
    const reprocess = await call(guest, 'POST', '/reprocess');
    expect(dataOf<{ retried: number }>(reprocess.body).retried).toBe(1);
    await settle();
    expect(google.calendars.get((await rowOf(guest))?.calendarId ?? '')?.size).toBe(1);
    expect((await viewOf(guest)).queue.failed).toBe(0);
    const audits = JSON.stringify(await database.select().from(auditEvents).where(eq(auditEvents.action, 'guest_google_calendar.reprocessed')));
    expect(audits).toContain('guest_google_calendar.reprocessed');
    expect(audits).not.toContain('refresh');
  });

  test('o reprocesso de outro hóspede não alcança os meus jobs', async () => {
    const [mine, other] = [await newGuest(), await newGuest()];
    await connect(mine, 'ivo-sync');
    await connect(other, 'jade-sync');
    const foreignJob = await database.insert(guestGoogleJobs).values({ tenantId: (await rowOf(mine))?.tenantId ?? '', connectionId: (await rowOf(mine))?.id ?? '', guestAccountId: mine.id, kind: 'backfill', dedupeKey: 'backfill', status: 'failed', lastError: 'rejected' }).returning({ id: guestGoogleJobs.id });
    const response = await call(other, 'POST', `/jobs/${foreignJob[0]?.id}/retry`);
    expect(response.status).toBe(404);
    expect((await database.select().from(guestGoogleJobs).where(eq(guestGoogleJobs.id, foreignJob[0]?.id ?? '')))[0]?.status).toBe('failed');
  });

  test('a rotina diária só reenfileira quem tem reserva à frente', async () => {
    const [busy, idle] = [await newGuest(), await newGuest()];
    await connect(busy, 'kai-sync');
    await connect(idle, 'lia-sync');
    await settle();
    await confirm(await stayOf(busy, '2035-12-02', '2035-12-04'));
    await settle();
    await database.execute(sql`UPDATE guest_google_connections SET next_reconcile_at = now() - interval '1 minute' WHERE guest_account_id IN (${busy.id}, ${idle.id})`);
    await worker().enqueueDueReconciles();
    const jobs = await database.select().from(guestGoogleJobs).where(eq(guestGoogleJobs.status, 'pending'));
    expect(jobs.filter((job) => job.guestAccountId === busy.id).length).toBe(1);
    expect(jobs.filter((job) => job.guestAccountId === idle.id).length).toBe(0);
    await settle();
  });
});

describe('Google Agenda do hóspede (limpeza)', () => {
  test('o pedido de exclusão da conta desconecta: revoga, apaga a agenda e as linhas', async () => {
    const guest = await newGuest();
    await connect(guest, 'mia-sync');
    await confirm(await stayOf(guest, '2036-01-02', '2036-01-04'));
    await settle();
    const calendarId = (await rowOf(guest))?.calendarId ?? '';
    expect(google.calendars.has(calendarId)).toBe(true);
    const response = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests/me/data-deletion-request`, ip: guest.ip, headers: { cookie: guest.cookie } });
    expect([200, 201]).toContain(response.status);
    expect(await rowOf(guest)).toBeUndefined();
    expect(google.calendars.has(calendarId)).toBe(false);
    expect(google.revoked).toContain('refresh-mia-sync');
  });

  test('desligar a chave da empresa limpa todas as conexões e nada mais é enviado', async () => {
    const guests = [await newGuest(), await newGuest()];
    for (const [index, guest] of guests.entries()) await connect(guest, `nina${index}-sync`);
    await settle();
    expect((await setSwitch(false)).status).toBe(200);
    for (const guest of guests) expect(await rowOf(guest)).toBeUndefined();
    expect((await database.select().from(guestGoogleConnections).where(and(eq(guestGoogleConnections.status, 'connected')))).length).toBe(0);
    expect((await database.select().from(guestGoogleJobs)).length).toBe(0);
    expect((await call(guests[0] as Guest, 'GET')).status).toBe(404);
    expect((await setSwitch(true)).status).toBe(200);
  });
});
