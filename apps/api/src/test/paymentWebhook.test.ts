// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { JobRecord } from '@adatechnology/job-queue-contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { and, eq, inArray, sql } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { auditEvents, companyPaymentConnections, reservations, tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';
import { MAIL_TEMPLATE_KEY } from '@/modules/mail/mail.constant';
import { createSettledApprovalLookup } from '@/modules/payments/settledApprovalLookup';
import { createStaffUserModule } from '@/modules/staff/staffUserModule';
import { TenantsService } from '@/modules/tenants/tenants.service';
import { setLogSink } from '@/shared/logging/logger';

import { buildValidCpf } from './cpfFixture';
import { listOutbox, settleMail, waitForMail } from './mailSupport';
import { startFakeAsaas } from './fakeAsaas';
import { buildExtraTenantParams, createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

setDefaultTimeout(60_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const API_KEY = '$aact_hmlg_FAKE-sandbox-key-for-webhook-tests-0001';
const WEBHOOK_TOKEN = 'webhook-token-for-settlement-tests-0123456789abcdef';
const OTHER_WEBHOOK_TOKEN = 'another-company-webhook-token-0123456789abcdef0123';
const GUEST_NAME = 'Hóspede Baixa Fictício';
const WEEKDAY_PRICING = { mode: 'weekday', weekdayPrices: [{ weekdays: [0, 1, 2, 3, 4], priceCents: 100_000 }, { weekdays: [5, 6], priceCents: 200_000 }] };
const MILLISECONDS_PER_DAY = 86_400_000;
const TOKEN_HEADER = 'asaas-access-token';

type Hold = { readonly reservationId: string; readonly code: string; readonly paymentId: string; readonly externalReference: string; readonly depositCents: number; readonly dates: { checkIn: string; checkOut: string } };
type ChargeRow = { status: string; provider_payment_id: string | null };
type EventRow = { status: string; tenant_key: string; event_id: string; hooked_at: Date | null };
type Notice = { title: string };

const fakeAsaas = startFakeAsaas();
let context: TestContext;
let ownerToken = '';
let tenantId = '';
let packageId = '';
let counter = 0;
let eventCounter = 0;
let dayCursor = 0;

const rowOf = async (reservationId: string) => (await database.select().from(reservations).where(eq(reservations.id, reservationId)))[0];
const idOfCode = async (code: string) => (await database.select({ id: reservations.id }).from(reservations).where(eq(reservations.code, code)))[0]?.id ?? '';
const jobsOf = (reservationId: string) => context.application.reservationJobs.queue.listByReference({ type: 'reservation', id: reservationId });
const jobOfKind = async (reservationId: string, kind: string): Promise<JobRecord | undefined> => (await jobsOf(reservationId)).filter((job) => job.kind === kind).at(-1);
const chargeOf = async (reservationId: string) => (await database.execute<ChargeRow>(sql`SELECT status, provider_payment_id FROM payment.charges WHERE reference = ${`reservation:${reservationId}`}`))[0];
const eventsOf = (tenantKey: string) => database.execute<EventRow>(sql`SELECT status, tenant_key, event_id, hooked_at FROM payment.payment_webhook_events WHERE tenant_key = ${tenantKey} ORDER BY received_at`);
// The history entries of refunds and chargebacks, without the notice id and the amount (checked by shape).
const reversalsOf = async (reservationId: string): Promise<unknown[]> => (await database.select().from(auditEvents)
  .where(and(eq(auditEvents.targetId, reservationId), eq(auditEvents.action, 'reservation.payment_reversed')))).map(({ metadata }) => {
  const { origin, changes, eventId, amountCents } = metadata as { origin: string; changes: unknown; eventId: unknown; amountCents: unknown };
  expect(typeof eventId).toBe('string');
  expect(typeof amountCents).toBe('number');
  return { origin, changes };
});
const confirmationsOf = async (reservationId: string): Promise<number> => (await database.select().from(auditEvents)
  .where(and(eq(auditEvents.targetId, reservationId), eq(auditEvents.action, 'reservation.status_changed'), sql`${auditEvents.metadata}->>'to' = 'confirmed'`))).length;

function nextDates(): { checkIn: string; checkOut: string } {
  dayCursor += 1;
  const start = new Date(Date.UTC(2033, 0, 1) + dayCursor * 3 * MILLISECONDS_PER_DAY);
  return { checkIn: start.toISOString().slice(0, 10), checkOut: new Date(start.getTime() + 2 * MILLISECONDS_PER_DAY).toISOString().slice(0, 10) };
}

// A Pix pre-reservation with its charge already made (the right-away attempt): the ids the provider's notice carries come from the fake account.
async function placeHold(dates: { checkIn: string; checkOut: string } = nextDates(), method: 'pix' | 'card' = 'pix'): Promise<Hold> {
  counter += 1;
  const response = await context.request({
    method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: `webhook-site-${counter}`,
    body: {
      kind: 'lodging', packageId, guestName: GUEST_NAME, guestPhone: `00966${String(counter).padStart(6, '0')}`, guestEmail: `baixa${counter}@example.invalid`, ...dates,
      guests: 2, notes: '', guestCpf: buildValidCpf(700 + counter), acceptsPrivacy: true, paymentMethod: method,
    },
  });
  expect(response.status).toBe(201);
  const body = dataOf<{ code: string; hold: { depositCents: number } }>(response.body);
  const reservationId = await idOfCode(body.code);
  const created = fakeAsaas.requests.filter((request) => request.method === 'POST' && request.path === (method === 'card' ? '/paymentLinks' : '/payments')).at(-1)?.body ?? {};
  const charge = (await database.execute<{ provider_charge_id: string }>(sql`SELECT provider_charge_id FROM payment.charges WHERE reference = ${`reservation:${reservationId}`}`))[0];
  return { reservationId, code: body.code, paymentId: charge?.provider_charge_id ?? '', externalReference: String(created['externalReference']), depositCents: body.hold.depositCents, dates };
}

function notice(params: { readonly hold: Hold; readonly event: string; readonly eventId?: string }): { readonly id: string; readonly event: string; readonly dateCreated: string; readonly payment: Record<string, unknown> } {
  eventCounter += 1;
  return {
    id: params.eventId ?? `evt_${eventCounter}_${Date.now()}`, event: params.event, dateCreated: '2033-01-01 10:00:00',
    payment: { id: params.hold.paymentId, value: params.hold.depositCents / 100, billingType: 'PIX', externalReference: params.hold.externalReference },
  };
}

function send(params: { readonly body: unknown; readonly token?: string | undefined; readonly company?: string; readonly ip?: string }) {
  return context.request({
    method: 'POST', path: `/v1/webhooks/payments/asaas/${params.company ?? tenantId}`, body: params.body, ip: params.ip ?? 'asaas-ip',
    ...(params.token === undefined ? {} : { headers: { [TOKEN_HEADER]: params.token } }),
  });
}

const ACCOUNT_STATUS_OF_EVENT: Readonly<Record<string, string>> = { PAYMENT_RECEIVED: 'RECEIVED', PAYMENT_CONFIRMED: 'CONFIRMED' };

// The notice a real payment makes: the account itself says it is paid (a card only approved for a CONFIRMED, cleared for a RECEIVED), which is what the worker asks before it believes the notice.
const sendOk = (hold: Hold, event = 'PAYMENT_RECEIVED', eventId?: string, ip?: string) => {
  const accountStatus = ACCOUNT_STATUS_OF_EVENT[event];
  if (accountStatus) fakeAsaas.markPaid(hold.paymentId, accountStatus);
  return send({ body: notice({ hold, event, ...(eventId ? { eventId } : {}) }), token: WEBHOOK_TOKEN, ...(ip ? { ip } : {}) });
};
const runWorker = () => context.application.reservationJobs.worker.runOnce();

// What the worker does when the timer comes due: the job runs through the real queue.
async function runJob(reservationId: string, kind: string): Promise<JobRecord> {
  const job = await jobOfKind(reservationId, kind);
  if (!job) throw new Error(`no ${kind} job`);
  await context.application.reservationJobs.queue.reschedule({ idempotencyKey: job.idempotencyKey, runAt: new Date() });
  await runWorker();
  return (await jobOfKind(reservationId, kind)) as JobRecord;
}

async function expireByTimer(hold: Hold): Promise<void> {
  await database.update(reservations).set({ holdExpiresAt: sql`now() - interval '1 hour'` }).where(eq(reservations.id, hold.reservationId));
  expect((await runJob(hold.reservationId, 'expire_hold')).status).toBe('done');
  expect((await rowOf(hold.reservationId))?.status).toBe('expired');
}

async function noticesOf(token: string): Promise<Notice[]> {
  return dataOf<Notice[]>((await context.request({ method: 'GET', path: '/v1/notifications', token })).body);
}

async function waitForNotice(titlePart: string): Promise<Notice> {
  const deadline = Date.now() + 8_000;
  while (Date.now() < deadline) {
    const found = (await noticesOf(ownerToken)).find((candidate) => candidate.title.includes(titlePart));
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`no notice with "${titlePart}"`);
}

async function ownerTokenOfNewCompany(slug: string): Promise<{ readonly companyId: string; readonly token: string }> {
  const other = await new TenantsService(database).create(buildExtraTenantParams(slug));
  const email = `dono-${slug}@teste.local`;
  await context.application.services.staffUsersService.createInitialOwner({ tenantId: other.id, name: 'Dono de outra empresa', email, password: 'senha-forte-123', ip: '127.0.0.1' });
  const userModule = await createStaffUserModule({ database, environment });
  return { companyId: other.id, token: (await userModule.useCases.authenticateLocal.execute({ email, password: 'senha-forte-123', companyId: other.id, ipAddress: '127.0.0.1' })).accessToken };
}

async function connect(params: { readonly token: string; readonly webhookToken: string }): Promise<void> {
  expect((await context.request({ method: 'PUT', path: '/v1/payments/connection', token: params.token, body: { apiKey: API_KEY, webhookToken: params.webhookToken } })).status).toBe(200);
  const tested = await context.request({ method: 'POST', path: '/v1/payments/connection/test', token: params.token });
  expect(dataOf<{ lastTestStatus: string }>(tested.body).lastTestStatus).toBe('valid');
}

beforeAll(async () => {
  context = await createTestContext({ paymentProviderFetch: fakeAsaas.fetch });
  ownerToken = await context.loginAsOwner();
  tenantId = (await database.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, SLUG)))[0]?.id ?? '';
  packageId = (await new PackagesService(createReservadaCatalogModule(database)).create({
    tenantId, input: { category: 'lodging', name: 'Chalé da baixa', priceCents: null, priceNote: '', includes: '', capacity: '', notes: '', position: 0, isPaused: false },
  })).id;
  const rules = await context.request({ method: 'PUT', path: `/v1/package-rules/${packageId}`, token: ownerToken, body: { details: { pricing: WEEKDAY_PRICING }, resourceIds: [], holdsCheckoutDay: false } });
  expect(rules.status).toBe(204);
  expect((await context.request({ method: 'PUT', path: '/v1/company/booking-rules', token: ownerToken, body: { isPrepaidBookingEnabled: true, paymentPlan: 'deposit' } })).status).toBe(200);
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await fakeAsaas.stop();
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

describe('fail-closed: no token configured, no route for that company', () => {
  test('without a connection, with an unknown or malformed company: 404, nothing stored', async () => {
    expect((await send({ body: { id: 'evt_x', event: 'PAYMENT_RECEIVED' }, token: WEBHOOK_TOKEN })).status).toBe(404);
    expect((await send({ body: {}, token: WEBHOOK_TOKEN, company: '00000000-0000-4000-8000-000000000000' })).status).toBe(404);
    expect((await send({ body: {}, token: WEBHOOK_TOKEN, company: 'not-a-uuid' })).status).toBe(404);
    expect(await eventsOf(tenantId)).toHaveLength(0);
  });

  test('a connection saved without the webhook token is also a 404 for that company', async () => {
    expect((await context.request({ method: 'PUT', path: '/v1/payments/connection', token: ownerToken, body: { apiKey: API_KEY } })).status).toBe(200);
    expect((await send({ body: { id: 'evt_x', event: 'PAYMENT_RECEIVED' }, token: WEBHOOK_TOKEN })).status).toBe(404);
    expect((await send({ body: { id: 'evt_x', event: 'PAYMENT_RECEIVED' } })).status).toBe(404);
    expect(await eventsOf(tenantId)).toHaveLength(0);
  });
});

describe('the connection tells the owner where to point the Asaas webhook', () => {
  test('the summary carries the company address and never the token', async () => {
    await connect({ token: ownerToken, webhookToken: WEBHOOK_TOKEN });
    const summary = dataOf<{ webhookUrl: string }>((await context.request({ method: 'GET', path: '/v1/payments/connection', token: ownerToken })).body);
    expect(summary.webhookUrl).toBe(`${environment.PUBLIC_BASE_URL.replace(/\/$/, '')}/v1/webhooks/payments/asaas/${tenantId}`);
    expect(JSON.stringify(summary)).not.toContain(WEBHOOK_TOKEN);
  });
});

describe('authentication of the notice', () => {
  test('a wrong token, a missing token and a near-miss token are 401: nothing stored, reservation untouched', async () => {
    const hold = await placeHold();
    for (const token of ['wrong-token', `${WEBHOOK_TOKEN}x`, WEBHOOK_TOKEN.slice(0, -1), undefined]) {
      const response = await send({ body: notice({ hold, event: 'PAYMENT_RECEIVED' }), token, ip: 'bad-token-ip' });
      expect(response.status).toBe(401);
    }
    expect(await eventsOf(tenantId)).toHaveLength(0);
    await runWorker();
    expect((await rowOf(hold.reservationId))?.status).toBe('awaiting_payment');
    expect((await chargeOf(hold.reservationId))?.status).toBe('pending');
  });

  test('guessing is rate limited per address', async () => {
    let last = 0;
    for (let attempt = 0; attempt < 40; attempt += 1) last = (await send({ body: { id: 'evt_guess', event: 'PAYMENT_RECEIVED' }, token: `guess-${attempt}`, ip: 'guesser-ip' })).status;
    expect(last).toBe(429);
  });

  test('an address that spent its wrong guesses is refused before any work, even with the right token', async () => {
    const hold = await placeHold();
    for (let attempt = 0; attempt < 30; attempt += 1) expect((await send({ body: { id: 'evt_guess', event: 'PAYMENT_RECEIVED' }, token: `wrong-${attempt}`, ip: 'locked-ip' })).status).toBe(401);
    const refused = await sendOk(hold, 'PAYMENT_RECEIVED', undefined, 'locked-ip');
    expect(refused.status).toBe(429);
    expect((await eventsOf(tenantId)).filter((row) => row.event_id.startsWith('evt_locked'))).toHaveLength(0);
    expect((await sendOk(hold, 'PAYMENT_RECEIVED', undefined, 'fresh-ip')).status).toBe(200);
  });

  test('a body that is not an Asaas notice is a 400 for the right token', async () => {
    expect((await send({ body: { hello: 'world' }, token: WEBHOOK_TOKEN })).status).toBe(400);
    expect((await context.request({ method: 'POST', path: `/v1/webhooks/payments/asaas/${tenantId}`, rawBody: 'not json', headers: { [TOKEN_HEADER]: WEBHOOK_TOKEN } })).status).toBe(400);
  });
});

describe('payment settles the reservation in the worker, once', () => {
  test('the route only stores and answers; the worker confirms, audits with origin asaas and stops the timers', async () => {
    const hold = await placeHold();
    const response = await sendOk(hold);
    expect(response.status).toBe(200);
    expect(dataOf<{ received: boolean; duplicate: boolean }>(response.body)).toEqual({ received: true, duplicate: false });
    expect((await rowOf(hold.reservationId))?.status).toBe('awaiting_payment');
    expect((await chargeOf(hold.reservationId))?.status).toBe('pending');
    const webhookJob = (await context.application.reservationJobs.queue.listByReference({ type: 'payment-webhook-event', id: (await database.execute<{ id: string }>(sql`SELECT id FROM payment.payment_webhook_events WHERE tenant_key = ${tenantId} ORDER BY received_at DESC LIMIT 1`))[0]?.id ?? '' }))[0];
    expect(webhookJob).toMatchObject({ kind: 'payment.process-webhook-event', ownerRef: tenantId, status: 'pending' });
    expect(Object.keys(webhookJob?.payload ?? {})).toEqual(['eventId']);
    await runWorker();
    const row = await rowOf(hold.reservationId);
    expect(row?.status).toBe('confirmed');
    expect((await chargeOf(hold.reservationId))?.status).toBe('approved');
    expect(await confirmationsOf(hold.reservationId)).toBe(1);
    const audit = (await database.select().from(auditEvents).where(and(eq(auditEvents.targetId, hold.reservationId), sql`${auditEvents.metadata}->>'to' = 'confirmed'`)))[0];
    expect(audit).toMatchObject({ actorKind: 'system', actorId: null, metadata: { from: 'awaiting_payment', to: 'confirmed', origin: 'asaas' } });
    expect((await jobOfKind(hold.reservationId, 'expire_hold'))?.status).toBe('cancelled');
    expect((await jobOfKind(hold.reservationId, 'create_charge'))?.status).toBe('cancelled');
    expect((await eventsOf(tenantId)).at(-1)).toMatchObject({ status: 'applied' });
    expect((await waitForNotice(`Pagamento recebido · ${hold.code}`)).title).toContain(hold.code);
  });

  test('the same notice twice, and a received after a confirmed, confirm once', async () => {
    const hold = await placeHold();
    expect(dataOf<{ duplicate: boolean }>((await sendOk(hold, 'PAYMENT_CONFIRMED', 'evt_same')).body).duplicate).toBe(false);
    expect(dataOf<{ duplicate: boolean }>((await sendOk(hold, 'PAYMENT_CONFIRMED', 'evt_same')).body).duplicate).toBe(true);
    await runWorker();
    expect((await rowOf(hold.reservationId))?.status).toBe('payment_confirming');
    expect((await sendOk(hold, 'PAYMENT_RECEIVED')).status).toBe(200);
    await runWorker();
    await runWorker();
    expect(await confirmationsOf(hold.reservationId)).toBe(1);
    expect((await rowOf(hold.reservationId))?.status).toBe('confirmed');
    expect(await eventsOf(tenantId).then((rows) => rows.filter((row) => row.event_id === 'evt_same'))).toHaveLength(1);
  });

  test('a received that arrives while the confirmed hook is still pending confirms, and the late hook leaves it confirmed', async () => {
    const hold = await placeHold();
    const setStatus = context.application.services.reservationsService.setStatusBySystem.bind(context.application.services.reservationsService);
    const service = context.application.services.reservationsService;
    service.setStatusBySystem = ((params) => { if (params.to === 'payment_confirming') throw new Error('hook interrupted'); return setStatus(params); }) as typeof service.setStatusBySystem;
    try {
      await sendOk(hold, 'PAYMENT_CONFIRMED', 'evt_race_confirmed');
      await runWorker();
      expect((await eventById('evt_race_confirmed'))).toMatchObject({ status: 'applied', hooked_at: null });
      expect((await rowOf(hold.reservationId))?.status).toBe('awaiting_payment');
      await sendOk(hold, 'PAYMENT_RECEIVED', 'evt_race_received');
      await runWorker();
      expect((await eventById('evt_race_received')).status).toBe('ignored');
      expect((await rowOf(hold.reservationId))?.status).toBe('confirmed');
    } finally {
      service.setStatusBySystem = setStatus;
    }
    await retryPending();
    expect((await rowOf(hold.reservationId))?.status).toBe('confirmed');
    expect(await confirmationsOf(hold.reservationId)).toBe(1);
    expect(await database.select().from(auditEvents).where(and(eq(auditEvents.targetId, hold.reservationId), sql`${auditEvents.metadata}->>'to' = 'payment_confirming'`))).toHaveLength(0);
    expect((await eventById('evt_race_confirmed')).hooked_at).not.toBeNull();
  });

  test('the confirmed hook, run after a verified received of the same charge, confirms instead of parking; the failed received settles on a manual reprocess and an exhausted job alerts', async () => {
    const hold = await placeHold();
    const service = context.application.services.reservationsService;
    const setStatus = service.setStatusBySystem.bind(service);
    service.setStatusBySystem = (() => { throw new Error('settlement interrupted'); }) as typeof service.setStatusBySystem;
    try {
      await sendOk(hold, 'PAYMENT_CONFIRMED', 'evt_order_confirmed');
      await runWorker();
      await sendOk(hold, 'PAYMENT_RECEIVED', 'evt_order_received');
      await runWorker();
      expect((await eventById('evt_order_received')).status).toBe('ignored');
      expect((await rowOf(hold.reservationId))?.status).toBe('awaiting_payment');
      await database.execute(sql`UPDATE job_queue.jobs SET attempts = max_attempts - 1, next_run_at = now() WHERE kind = 'payment.process-webhook-event' AND owner_ref = ${tenantId} AND payload->>'eventId' = ${(await eventById('evt_order_received')).id}`);
      await runWorker();
    } finally {
      service.setStatusBySystem = setStatus;
    }
    expect((await waitForNotice('Uma tarefa automática de reserva falhou')).title).toContain('falhou');
    await retryPending();
    expect((await rowOf(hold.reservationId))?.status).toBe('confirmed');
    const received = await eventById('evt_order_received');
    expect((await ownerPost(`/${received.id}/reprocess`)).status).toBe(200);
    expect((await rowOf(hold.reservationId))?.status).toBe('confirmed');
    expect(await confirmationsOf(hold.reservationId)).toBe(1);
  });

  test('a cleared payment for a reservation cancelled while it waited for the money changes nothing and tells the team to look at a refund', async () => {
    const hold = await placeHold();
    await sendOk(hold, 'PAYMENT_CONFIRMED');
    await runWorker();
    expect((await rowOf(hold.reservationId))?.status).toBe('payment_confirming');
    await context.request({ method: 'POST', path: `/v1/reservations/${hold.reservationId}/status`, token: ownerToken, body: { status: 'cancelled', note: '' } });
    await runWorker();
    await sendOk(hold, 'PAYMENT_RECEIVED');
    await runWorker();
    expect((await rowOf(hold.reservationId))?.status).toBe('cancelled');
    expect((await waitForNotice(`Dinheiro compensado numa reserva encerrada · ${hold.code}`)).title).toContain(hold.code);
    expect(await countNotices(`Pagamento recebido · ${hold.code}`)).toBe(0);
    expect(await confirmationsOf(hold.reservationId)).toBe(0);
  });

  test('two workers at once over two notices of one payment: one confirmation', async () => {
    const hold = await placeHold();
    await sendOk(hold, 'PAYMENT_CONFIRMED');
    await sendOk(hold, 'PAYMENT_RECEIVED');
    await Promise.all([runWorker(), runWorker()]);
    await runWorker();
    expect(await confirmationsOf(hold.reservationId)).toBe(1);
    expect((await chargeOf(hold.reservationId))?.status).toBe('approved');
  });

  test('the process dies after storing the notice: the recovery finds it and settles it', async () => {
    const hold = await placeHold();
    await sendOk(hold);
    await database.execute(sql`DELETE FROM job_queue.jobs WHERE kind = 'payment.process-webhook-event' AND owner_ref = ${tenantId} AND status = 'pending'`);
    await runWorker();
    expect((await rowOf(hold.reservationId))?.status).toBe('awaiting_payment');
    expect(await context.application.paymentWebhookRecovery.runOnce({ olderThanMs: 0 })).toBeGreaterThan(0);
    expect((await rowOf(hold.reservationId))?.status).toBe('confirmed');
    expect(await confirmationsOf(hold.reservationId)).toBe(1);
  });

  test('a declined card keeps the hold: the charge fails, the reservation still waits for payment', async () => {
    const hold = await placeHold();
    expect((await sendOk(hold, 'PAYMENT_CREDIT_CARD_CAPTURE_REFUSED')).status).toBe(200);
    await runWorker();
    expect((await chargeOf(hold.reservationId))?.status).toBe('failed');
    const row = await rowOf(hold.reservationId);
    expect(row?.status).toBe('awaiting_payment');
    expect((await jobOfKind(hold.reservationId, 'expire_hold'))?.status).toBe('pending');
    expect(await confirmationsOf(hold.reservationId)).toBe(0);
  });

  test('a refund or a chargeback is recorded on the charge and tells the team; the reservation is left alone', async () => {
    const hold = await placeHold();
    await sendOk(hold);
    await runWorker();
    fakeAsaas.markPaid(hold.paymentId, 'REFUNDED');
    expect((await sendOk(hold, 'PAYMENT_REFUNDED')).status).toBe(200);
    await runWorker();
    expect((await chargeOf(hold.reservationId))?.status).toBe('refunded');
    expect((await rowOf(hold.reservationId))?.status).toBe('confirmed');
    expect((await waitForNotice(`Estorno ou contestação de pagamento · ${hold.code}`)).title).toContain(hold.code);
    expect(await reversalsOf(hold.reservationId)).toEqual([{ origin: 'asaas', changes: [{ field: 'payment', from: 'approved', to: 'refunded' }] }]);
    const refundMail = await waitForMail((mail) => mail.subject.includes(hold.code) && mail.subject.includes('estornado'));
    expect(refundMail.html).not.toContain('{{');
    // The WhatsApp notice goes to the durable queue (sent only inside the 24-hour window, decided when it is sent); one per notice.
    const refundJobs = await database.execute<{ template_name: string }>(sql`SELECT template_name FROM whatsapp_outbound_jobs WHERE reservation_id = ${hold.reservationId} AND idempotency_key LIKE 'wa:payment-refunded:%'`);
    expect(refundJobs.map((job) => job.template_name)).toEqual(['aviso_estorno_pagamento']);
    const chargeback = await placeHold();
    await sendOk(chargeback);
    await runWorker();
    fakeAsaas.markPaid(chargeback.paymentId, 'CHARGEBACK_REQUESTED');
    await sendOk(chargeback, 'PAYMENT_CHARGEBACK_REQUESTED');
    await runWorker();
    expect((await chargeOf(chargeback.reservationId))?.status).toBe('chargeback');
    expect((await rowOf(chargeback.reservationId))?.status).toBe('confirmed');
    expect((await waitForNotice(`Estorno ou contestação de pagamento · ${chargeback.code}`)).title).toContain(chargeback.code);
    expect(await reversalsOf(chargeback.reservationId)).toEqual([{ origin: 'asaas', changes: [{ field: 'payment', from: 'approved', to: 'chargeback' }] }]);
    await settleMail();
    // The guest started the chargeback: no "your payment was refunded" e-mail.
    expect((await listOutbox()).filter((mail) => mail.subject.includes(chargeback.code) && mail.subject.includes('estornado'))).toHaveLength(0);
    expect(await database.execute(sql`SELECT id FROM whatsapp_outbound_jobs WHERE reservation_id = ${chargeback.reservationId} AND idempotency_key LIKE 'wa:payment-refunded:%'`)).toHaveLength(0);
  });
});

type EventDetail = { id: string; status: string; attempts: number; last_error: string | null; hooked_at: Date | null };
const eventById = async (providerEventId: string) => (await database.execute<EventDetail>(sql`SELECT id, status, attempts, last_error, hooked_at FROM payment.payment_webhook_events WHERE event_id = ${providerEventId}`))[0] as EventDetail;
// The recovery waits longer after each try: the tests move the clock by moving the notices' last-try time back.
const ageEvents = () => database.execute(sql`UPDATE payment.payment_webhook_events SET processed_at = now() - interval '1 day', received_at = received_at - interval '1 day' WHERE tenant_key = ${tenantId}`);
const retryPending = async () => { await ageEvents(); return context.application.paymentWebhookRecovery.runOnce({ olderThanMs: 0 }); };

describe('the provider has the last word on every payment', () => {
  test('a notice the account does not confirm (forged, or ahead of the payment) settles nothing and tells the team; the real payment settles it on the retry', async () => {
    const hold = await placeHold();
    expect((await send({ body: notice({ hold, event: 'PAYMENT_RECEIVED' }), token: WEBHOOK_TOKEN })).status).toBe(200);
    await runWorker();
    expect((await rowOf(hold.reservationId))?.status).toBe('awaiting_payment');
    expect(await confirmationsOf(hold.reservationId)).toBe(0);
    expect((await eventsOf(tenantId)).at(-1)).toMatchObject({ status: 'failed', hooked_at: null });
    expect(await chargeOf(hold.reservationId)).toMatchObject({ status: 'pending', provider_payment_id: null });
    expect((await waitForNotice(`Aviso de pagamento não confirmado no Asaas · ${hold.code}`)).title).toContain(hold.code);
    fakeAsaas.markPaid(hold.paymentId);
    expect(await retryPending()).toBeGreaterThan(0);
    expect((await rowOf(hold.reservationId))?.status).toBe('confirmed');
    expect(await chargeOf(hold.reservationId)).toMatchObject({ status: 'approved' });
    expect(await confirmationsOf(hold.reservationId)).toBe(1);
    expect(await countNotices(`não confirmado no Asaas · ${hold.code}`)).toBe(1);
  });

  test('a forged notice leaves the charge open for the guest and the team; the hold expiry still takes it off the provider, and a genuine notice afterwards settles normally', async () => {
    const hold = await placeHold();
    const forgedEventId = `evt_forged_${Date.now()}`;
    expect((await send({ body: notice({ hold, event: 'PAYMENT_CONFIRMED', eventId: forgedEventId }), token: WEBHOOK_TOKEN })).status).toBe(200);
    await runWorker();
    await retryPending();
    expect(await chargeOf(hold.reservationId)).toMatchObject({ status: 'pending' });
    const staffView = dataOf<{ charges: { status: string }[] }>((await context.request({ method: 'GET', path: `/v1/reservations/${hold.reservationId}/payment`, token: ownerToken })).body);
    expect(staffView.charges.map((charge) => charge.status)).toEqual(['pending']);
    expect(await countNotices(`não confirmado no Asaas · ${hold.code}`)).toBe(1);
    await expireByTimer(hold);
    await runWorker();
    expect(fakeAsaas.deletedIds).toContain(hold.paymentId);
    expect((await chargeOf(hold.reservationId))?.status).toBe('failed');
  });

  test('a genuine notice after a forged one for the same charge settles it once', async () => {
    const hold = await placeHold();
    expect((await send({ body: notice({ hold, event: 'PAYMENT_RECEIVED' }), token: WEBHOOK_TOKEN })).status).toBe(200);
    await runWorker();
    expect((await rowOf(hold.reservationId))?.status).toBe('awaiting_payment');
    expect((await sendOk(hold, 'PAYMENT_RECEIVED', undefined, 'asaas-ip-genuine')).status).toBe(200);
    await runWorker();
    expect((await rowOf(hold.reservationId))?.status).toBe('confirmed');
    expect(await chargeOf(hold.reservationId)).toMatchObject({ status: 'approved' });
    expect(await confirmationsOf(hold.reservationId)).toBe(1);
  });

  test('a payment received for less than the charge, or still pending, at the account is not believed', async () => {
    const underpaid = await placeHold();
    await sendOk(underpaid);
    fakeAsaas.markPaid(underpaid.paymentId, 'RECEIVED', underpaid.depositCents / 100 - 1);
    await runWorker();
    expect((await rowOf(underpaid.reservationId))?.status).toBe('awaiting_payment');
    const refunded = await placeHold();
    await send({ body: notice({ hold: refunded, event: 'PAYMENT_CONFIRMED' }), token: WEBHOOK_TOKEN });
    fakeAsaas.markPaid(refunded.paymentId, 'REFUNDED');
    await runWorker();
    expect((await rowOf(refunded.reservationId))?.status).toBe('awaiting_payment');
    expect(await confirmationsOf(underpaid.reservationId) + await confirmationsOf(refunded.reservationId)).toBe(0);
  });

  test('the provider unreachable is a retry, not a verdict: no alert, nothing settled, and the next try settles it', async () => {
    const hold = await placeHold();
    await sendOk(hold);
    fakeAsaas.setMode('down');
    await runWorker();
    fakeAsaas.setMode('ok');
    expect((await rowOf(hold.reservationId))?.status).toBe('awaiting_payment');
    expect((await noticesOf(ownerToken)).some((candidate) => candidate.title.includes(`não confirmado no Asaas · ${hold.code}`))).toBe(false);
    expect(await retryPending()).toBeGreaterThan(0);
    expect((await rowOf(hold.reservationId))?.status).toBe('confirmed');
  });
  test('a forged refund, chargeback or failure on a genuinely approved charge leaves it approved and tells the team once; the genuine refund after it is applied', async () => {
    const hold = await placeHold();
    await sendOk(hold);
    await runWorker();
    for (const event of ['PAYMENT_REFUNDED', 'PAYMENT_CHARGEBACK_REQUESTED', 'PAYMENT_DELETED']) {
      expect((await send({ body: notice({ hold, event }), token: WEBHOOK_TOKEN })).status).toBe(200);
      await runWorker();
      await retryPending();
    }
    expect(await chargeOf(hold.reservationId)).toMatchObject({ status: 'approved' });
    expect((await eventsOf(tenantId)).slice(-3).map((row) => row.status)).toEqual(['failed', 'failed', 'failed']);
    expect(await countNotices(`Aviso de estorno ou falha não confirmado no Asaas · ${hold.code}`)).toBe(3);
    fakeAsaas.markPaid(hold.paymentId, 'REFUNDED');
    expect(await retryPending()).toBeGreaterThan(0);
    expect(await chargeOf(hold.reservationId)).toMatchObject({ status: 'refunded' });
  });

  test('a forged refund while the provider is unreachable is a retry without an alert', async () => {
    const hold = await placeHold();
    await sendOk(hold);
    await runWorker();
    fakeAsaas.setMode('down');
    await send({ body: notice({ hold, event: 'PAYMENT_REFUNDED' }), token: WEBHOOK_TOKEN });
    await runWorker();
    fakeAsaas.setMode('ok');
    expect(await chargeOf(hold.reservationId)).toMatchObject({ status: 'approved' });
    expect(await countNotices(`Aviso de estorno ou falha não confirmado no Asaas · ${hold.code}`)).toBe(0);
  });
});

describe('card link: the payment that paid is not the charge, and the link ties them together', () => {
  test('the notice carries pay_… and the link: it matches the charge, confirms at the card approval, and stores the payment id', async () => {
    const hold = await placeHold(nextDates(), 'card');
    expect(hold.paymentId).toStartWith('link:');
    const linkId = hold.paymentId.slice('link:'.length);
    const paymentId = fakeAsaas.seedLinkPayment({ linkId, value: hold.depositCents / 100, status: 'CONFIRMED' });
    const body = { id: `evt_link_${Date.now()}`, event: 'PAYMENT_CONFIRMED', dateCreated: '2033-01-01 10:00:00', payment: { id: paymentId, value: hold.depositCents / 100, billingType: 'CREDIT_CARD', paymentLink: linkId } };
    expect((await send({ body, token: WEBHOOK_TOKEN })).status).toBe(200);
    await runWorker();
    // Owner decision 2026-12-05: the card's approval confirms the stay at once; the money clearing later changes nothing.
    expect((await rowOf(hold.reservationId))?.status).toBe('confirmed');
    expect(await chargeOf(hold.reservationId)).toMatchObject({ status: 'approved', provider_payment_id: paymentId });
    expect(await confirmationsOf(hold.reservationId)).toBe(1);
    fakeAsaas.markPaid(paymentId, 'RECEIVED');
    expect((await send({ body: { ...body, id: `evt_link_received_${Date.now()}`, event: 'PAYMENT_RECEIVED' }, token: WEBHOOK_TOKEN })).status).toBe(200);
    await runWorker();
    expect((await rowOf(hold.reservationId))?.status).toBe('confirmed');
    expect(await confirmationsOf(hold.reservationId)).toBe(1);
    // The module ignores the cleared notice (the charge was already approved); the product settles it.
    expect((await eventsOf(tenantId)).at(-2)).toMatchObject({ status: 'applied' });
    expect((await eventsOf(tenantId)).at(-1)).toMatchObject({ status: 'ignored' });
  });

  test('a payment of another link claiming this link in the notice is refused by the account lookup', async () => {
    const hold = await placeHold(nextDates(), 'card');
    const linkId = hold.paymentId.slice('link:'.length);
    const paymentId = fakeAsaas.seedLinkPayment({ linkId: 'lnk_someone_else', value: hold.depositCents / 100, status: 'CONFIRMED' });
    const body = { id: `evt_link_${Date.now()}`, event: 'PAYMENT_CONFIRMED', dateCreated: '2033-01-01 10:00:00', payment: { id: paymentId, value: hold.depositCents / 100, billingType: 'CREDIT_CARD', paymentLink: linkId } };
    expect((await send({ body, token: WEBHOOK_TOKEN })).status).toBe(200);
    await runWorker();
    expect((await rowOf(hold.reservationId))?.status).toBe('awaiting_payment');
    expect((await waitForNotice(`Aviso de pagamento não confirmado no Asaas · ${hold.code}`)).title).toContain(hold.code);
  });
});

const eventsRoute = (path: string) => `/v1/payments/webhook-events${path}`;
const ownerPost = (path: string, body?: unknown, token = ownerToken) => context.request({ method: 'POST', path: eventsRoute(path), token, ...(body === undefined ? {} : { body }) });
const countNotices = async (titlePart: string) => (await noticesOf(ownerToken)).filter((candidate) => candidate.title.includes(titlePart)).length;
const GIVEN_UP_TITLE = 'Um aviso de pagamento não pôde ser processado';

// A notice no charge of this company answers to (a payment the system never created).
async function sendStranger(): Promise<string> {
  eventCounter += 1;
  const id = `evt_stranger_${eventCounter}_${Date.now()}`;
  const body = { id, event: 'PAYMENT_RECEIVED', dateCreated: '2033-01-01 10:00:00', payment: { id: `pay_nobody_${eventCounter}`, value: 100, billingType: 'PIX', externalReference: `reservation:${crypto.randomUUID()}#nobody` } };
  expect((await send({ body, token: WEBHOOK_TOKEN })).status).toBe(200);
  await runWorker();
  return id;
}

// A notice the provider will not confirm (yet): applied, reservation not updated.
async function sendUnconfirmed(): Promise<{ readonly hold: Hold; readonly providerEventId: string }> {
  const hold = await placeHold();
  const body = notice({ hold, event: 'PAYMENT_RECEIVED' });
  expect((await send({ body, token: WEBHOOK_TOKEN })).status).toBe(200);
  await runWorker();
  return { hold, providerEventId: body.id };
}

describe('stranded notices: recovery with a cap, an alert once, and a way for a person to move them', () => {
  // Notices left by earlier tests share the company: every recovery pass here would push them toward the cap and add alerts that are not the one under test.
  beforeEach(async () => {
    await database.execute(sql`UPDATE payment.payment_webhook_events SET status = 'ignored', hooked_at = now() WHERE tenant_key = ${tenantId} AND status IN ('unmatched', 'failed', 'received', 'applied')`);
  });

  test('a notice no charge answers to is tried again with a growing wait, then given up with one alert; only a person moves it after', async () => {
    const providerEventId = await sendStranger();
    expect(await eventById(providerEventId)).toMatchObject({ status: 'unmatched' });
    const before = (await eventById(providerEventId)).attempts;
    expect(await context.application.paymentWebhookRecovery.runOnce({ olderThanMs: 0 })).toBe(0);
    expect((await eventById(providerEventId)).attempts).toBe(before);
    await database.execute(sql`UPDATE payment.payment_webhook_events SET attempts = 9 WHERE event_id = ${providerEventId}`);
    await retryPending();
    expect((await eventById(providerEventId)).attempts).toBe(10);
    await waitForNotice(GIVEN_UP_TITLE);
    const countAfterGivingUp = await countNotices(GIVEN_UP_TITLE);
    await retryPending();
    expect((await eventById(providerEventId)).attempts).toBe(10);
    expect(await countNotices(GIVEN_UP_TITLE)).toBe(countAfterGivingUp);
  });

  test('a value below the charge is never retried by itself and the list says why in plain language', async () => {
    const hold = await placeHold();
    const body = notice({ hold, event: 'PAYMENT_RECEIVED' });
    body.payment['value'] = hold.depositCents / 100 - 1;
    fakeAsaas.markPaid(hold.paymentId);
    expect((await send({ body, token: WEBHOOK_TOKEN })).status).toBe(200);
    await runWorker();
    const stored = await eventById(body.id);
    expect(stored.status).toBe('failed');
    await retryPending();
    expect((await eventById(body.id)).attempts).toBe(stored.attempts);
    const listed = dataOf<{ id: string; state: string; reason: string; isGivenUp: boolean; canReprocess: boolean }[]>((await context.request({ method: 'GET', path: eventsRoute(''), token: ownerToken })).body);
    const item = listed.find((candidate) => candidate.id === stored.id);
    expect(item).toMatchObject({ state: 'amount_mismatch', isGivenUp: true, canReprocess: true });
    expect(item?.reason).toContain('valor');
    expect(JSON.stringify(listed)).not.toContain('valor divergente');
  });

  test('a reservation update that keeps failing is capped too: one alert, then it stays for a person', async () => {
    const { hold, providerEventId } = await sendUnconfirmed();
    expect(await countNotices(`não confirmado no Asaas · ${hold.code}`)).toBe(1);
    await database.execute(sql`UPDATE payment.payment_webhook_events SET attempts = 9 WHERE event_id = ${providerEventId}`);
    await retryPending();
    expect((await eventById(providerEventId)).attempts).toBeGreaterThanOrEqual(10);
    const attempts = (await eventById(providerEventId)).attempts;
    await retryPending();
    expect((await eventById(providerEventId)).attempts).toBe(attempts);
    expect((await rowOf(hold.reservationId))?.status).toBe('awaiting_payment');
  });

  test('two recovery passes at once try each notice once (one instance at a time)', async () => {
    const providerEventId = await sendStranger();
    await ageEvents();
    const before = (await eventById(providerEventId)).attempts;
    await Promise.all([context.application.paymentWebhookRecovery.runOnce({ olderThanMs: 0 }), context.application.paymentWebhookRecovery.runOnce({ olderThanMs: 0 })]);
    expect((await eventById(providerEventId)).attempts).toBe(before + 1);
  });

  test('the owner reprocesses one notice: settles it once the account confirms, audited with actor, target and address', async () => {
    const { hold, providerEventId } = await sendUnconfirmed();
    const stored = await eventById(providerEventId);
    const stillWaiting = await ownerPost(`/${stored.id}/reprocess`);
    expect(dataOf<{ outcome: string; state: string }>(stillWaiting.body)).toMatchObject({ outcome: 'not_settled', state: 'provider_not_confirming' });
    fakeAsaas.markPaid(hold.paymentId);
    const settled = await ownerPost(`/${stored.id}/reprocess`);
    expect(settled.status).toBe(200);
    expect(dataOf<{ outcome: string; state: string }>(settled.body)).toMatchObject({ outcome: 'settled', state: 'done' });
    expect((await rowOf(hold.reservationId))?.status).toBe('confirmed');
    const audits = await database.select().from(auditEvents).where(and(eq(auditEvents.targetId, stored.id), eq(auditEvents.action, 'payment_webhook_event.reprocessed'))).orderBy(auditEvents.createdAt);
    expect(audits).toHaveLength(2);
    expect(audits[1]).toMatchObject({ actorKind: 'staff', targetKind: 'payment_webhook_event', metadata: { stateBefore: 'provider_not_confirming', stateAfter: 'done' } });
    expect(audits[1]?.actorId).toBeTruthy();
    expect(audits[1]?.ip).toBeTruthy();
    expect(await confirmationsOf(hold.reservationId)).toBe(1);
  });

  test('bulk reprocess gives a line per notice (settled, still waiting, not found) and audits each', async () => {
    const paid = await sendUnconfirmed();
    const unpaid = await sendUnconfirmed();
    fakeAsaas.markPaid(paid.hold.paymentId);
    const ids = [(await eventById(paid.providerEventId)).id, (await eventById(unpaid.providerEventId)).id, crypto.randomUUID()];
    const response = await ownerPost('/reprocess', { eventIds: ids });
    expect(response.status).toBe(200);
    const summary = dataOf<{ attempted: number; settled: number; results: { eventId: string; outcome: string }[] }>(response.body);
    expect(summary).toMatchObject({ attempted: 2, settled: 1 });
    expect(Object.fromEntries(summary.results.map((item) => [item.eventId, item.outcome]))).toEqual({ [ids[0] ?? '']: 'settled', [ids[1] ?? '']: 'not_settled', [ids[2] ?? '']: 'not_found' });
    expect((await rowOf(paid.hold.reservationId))?.status).toBe('confirmed');
    expect((await rowOf(unpaid.hold.reservationId))?.status).toBe('awaiting_payment');
    expect(await database.select().from(auditEvents).where(and(inArray(auditEvents.targetId, ids), eq(auditEvents.action, 'payment_webhook_event.reprocessed')))).toHaveLength(2);
    expect((await ownerPost('/reprocess')).status).toBe(200);
    expect((await ownerPost('/reprocess', { eventIds: ['not-a-uuid'] })).status).toBe(400);
  });

  test("another company's owner can neither see nor reprocess this company's notices", async () => {
    const { providerEventId } = await sendUnconfirmed();
    const stored = await eventById(providerEventId);
    const other = await ownerTokenOfNewCompany('empresa-avisos-b');
    expect((await ownerPost(`/${stored.id}/reprocess`, undefined, other.token)).status).toBe(404);
    const summary = dataOf<{ results: { outcome: string }[] }>((await ownerPost('/reprocess', { eventIds: [stored.id] }, other.token)).body);
    expect(summary.results.map((item) => item.outcome)).toEqual(['not_found']);
    const theirs = dataOf<{ id: string }[]>((await context.request({ method: 'GET', path: eventsRoute('?scope=all'), token: other.token })).body);
    expect(theirs.some((item) => item.id === stored.id)).toBe(false);
    expect((await context.request({ method: 'GET', path: eventsRoute(''), token: '' })).status).toBe(401);
  });
});

describe('one company never touches another', () => {
  test("a notice sent to another company's address, with its own token, cannot settle this company's reservation", async () => {
    const other = await ownerTokenOfNewCompany('empresa-baixa-b');
    await connect({ token: other.token, webhookToken: OTHER_WEBHOOK_TOKEN });
    const hold = await placeHold();
    expect((await send({ body: notice({ hold, event: 'PAYMENT_RECEIVED' }), token: WEBHOOK_TOKEN, company: other.companyId, ip: 'cross-ip' })).status).toBe(401);
    expect((await send({ body: notice({ hold, event: 'PAYMENT_RECEIVED' }), token: OTHER_WEBHOOK_TOKEN, company: tenantId, ip: 'cross-ip-2' })).status).toBe(401);
    expect((await send({ body: notice({ hold, event: 'PAYMENT_RECEIVED' }), token: OTHER_WEBHOOK_TOKEN, company: other.companyId, ip: 'cross-ip-3' })).status).toBe(200);
    await runWorker();
    await runWorker();
    const [stored] = await eventsOf(other.companyId);
    expect(stored).toMatchObject({ tenant_key: other.companyId, status: 'unmatched' });
    expect((await rowOf(hold.reservationId))?.status).toBe('awaiting_payment');
    expect((await chargeOf(hold.reservationId))?.status).toBe('pending');
    expect(await confirmationsOf(hold.reservationId)).toBe(0);
  });
});

describe('the pending charge leaves the provider when the hold closes', () => {
  test('hold expiry cancels the charge through the queue, once, and the guest has nothing left to pay', async () => {
    const hold = await placeHold();
    fakeAsaas.clear();
    await expireByTimer(hold);
    const cancelJob = await jobOfKind(hold.reservationId, 'cancel_charge');
    expect(cancelJob).toMatchObject({ ownerRef: tenantId, payload: { tenantId, reservationId: hold.reservationId } });
    await runWorker();
    expect((await jobOfKind(hold.reservationId, 'cancel_charge'))?.status).toBe('done');
    expect(fakeAsaas.deletedIds).toEqual([hold.paymentId]);
    expect((await chargeOf(hold.reservationId))?.status).toBe('failed');
    await runJob(hold.reservationId, 'cancel_charge');
    expect(fakeAsaas.deletedIds).toEqual([hold.paymentId]);
  });

  test('the team cancelling the hold does the same; the provider refusing to delete ends the job failed and tells the team', async () => {
    const hold = await placeHold();
    fakeAsaas.clear();
    expect((await context.request({ method: 'POST', path: `/v1/reservations/${hold.reservationId}/status`, token: ownerToken, body: { status: 'cancelled', note: 'desistiu' } })).status).toBe(200);
    await runWorker();
    expect(fakeAsaas.deletedIds).toEqual([hold.paymentId]);
    const refused = await placeHold();
    fakeAsaas.setRefusesDelete(true);
    await context.request({ method: 'POST', path: `/v1/reservations/${refused.reservationId}/status`, token: ownerToken, body: { status: 'cancelled', note: '' } });
    await runWorker();
    fakeAsaas.setRefusesDelete(false);
    const job = await jobOfKind(refused.reservationId, 'cancel_charge');
    expect(job?.status).toBe('failed');
    expect(job?.lastError ?? '').not.toContain('cobranca ja paga');
    expect((await chargeOf(refused.reservationId))?.status).toBe('pending');
    expect((await waitForNotice('Uma tarefa automática de reserva falhou')).title).toBeTruthy();
  });

  test('a company that never connected a provider gets no cancel job when a hold expires', async () => {
    const [savedConnection] = await database.select().from(companyPaymentConnections).where(eq(companyPaymentConnections.tenantId, tenantId));
    await database.delete(companyPaymentConnections).where(eq(companyPaymentConnections.tenantId, tenantId));
    const placed = await context.application.services.placeHold.holdOrRequest({
      tenantId, channel: 'panel', ip: '127.0.0.1',
      input: { kind: 'lodging', packageId, guestName: GUEST_NAME, guestPhone: '00966777001', guestEmail: null, ...nextDates(), guests: 2, adults: 2, children: 0, childrenAges: [], notes: '' },
    });
    const reservationId = placed.reservation.id;
    await database.update(reservations).set({ holdExpiresAt: sql`now() - interval '1 hour'` }).where(eq(reservations.id, reservationId));
    await runJob(reservationId, 'expire_hold');
    expect((await jobsOf(reservationId)).map((job) => job.kind)).toEqual(['expire_hold']);
    if (savedConnection) await database.insert(companyPaymentConnections).values(savedConnection);
  });
});

describe('late payment (D1): payment after the hold expired', () => {
  test('dates still free: the reservation comes back confirmed, audited with the origin, and the team is told', async () => {
    const hold = await placeHold();
    await expireByTimer(hold);
    await runWorker();
    expect((await chargeOf(hold.reservationId))?.status).toBe('failed');
    await sendOk(hold);
    await runWorker();
    expect((await rowOf(hold.reservationId))?.status).toBe('confirmed');
    expect((await chargeOf(hold.reservationId))?.status).toBe('approved');
    const audit = (await database.select().from(auditEvents).where(and(eq(auditEvents.targetId, hold.reservationId), sql`${auditEvents.metadata}->>'to' = 'confirmed'`)))[0];
    expect(audit?.metadata).toMatchObject({ from: 'expired', to: 'confirmed', origin: 'asaas' });
    expect((await waitForNotice(`Pagamento tardio: reserva reaberta · ${hold.code}`)).title).toContain(hold.code);
  });

  test('dates taken meanwhile: the reservation stays expired, the payment is recorded, the team is told to refund or move the guest', async () => {
    const hold = await placeHold();
    await expireByTimer(hold);
    await runWorker();
    const taker = await placeHold(hold.dates);
    expect((await rowOf(taker.reservationId))?.status).toBe('awaiting_payment');
    expect((await sendOk(hold)).status).toBe(200);
    await runWorker();
    expect((await rowOf(hold.reservationId))?.status).toBe('expired');
    expect((await chargeOf(hold.reservationId))?.status).toBe('approved');
    expect((await rowOf(taker.reservationId))?.status).toBe('awaiting_payment');
    expect(await confirmationsOf(hold.reservationId)).toBe(0);
    expect((await eventsOf(tenantId)).at(-1)).toMatchObject({ status: 'applied' });
    expect((await waitForNotice(`Pagamento tardio: datas ocupadas · ${hold.code}`)).title).toContain(hold.code);
  });

  test('a payment for a cancelled reservation changes nothing and asks the team to look', async () => {
    const hold = await placeHold();
    await context.request({ method: 'POST', path: `/v1/reservations/${hold.reservationId}/status`, token: ownerToken, body: { status: 'cancelled', note: '' } });
    await runWorker();
    await sendOk(hold);
    await runWorker();
    expect((await rowOf(hold.reservationId))?.status).toBe('cancelled');
    expect((await waitForNotice(`Dinheiro compensado numa reserva encerrada · ${hold.code}`)).title).toContain(hold.code);
  });
});

describe('ids only: nothing personal reaches a log line or a job', () => {
  test('the whole webhook and settlement path leaves no guest data, token or key in logs or job payloads', async () => {
    const lines: string[] = [];
    setLogSink((line) => lines.push(line));
    const hold = await placeHold();
    await send({ body: notice({ hold, event: 'PAYMENT_RECEIVED' }), token: 'wrong', ip: 'log-ip' });
    await sendOk(hold);
    await runWorker();
    setLogSink(undefined);
    const text = lines.join('\n');
    for (const secret of [WEBHOOK_TOKEN, API_KEY, GUEST_NAME, `baixa${counter}@example.invalid`, hold.externalReference]) expect(text).not.toContain(secret);
    expect(text).toContain('approved charge settled');
    const jobs = await database.execute<{ payload: unknown }>(sql`SELECT payload FROM job_queue.jobs WHERE kind = 'payment.process-webhook-event' AND owner_ref = ${tenantId}`);
    for (const job of jobs) expect(Object.keys(job.payload as Record<string, unknown>)).toEqual(['eventId']);
  });
});

describe('the webhook token is made by the server', () => {
  test('generating shows the token once, replaces the old one at once, audits without the value and never reads back', async () => {
    const response = await context.request({ method: 'POST', path: '/v1/payments/connection/webhook-token', token: ownerToken });
    expect(response.status).toBe(201);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const generated = dataOf<{ webhookToken: string; webhookUrl: string; hasWebhookToken: boolean }>(response.body);
    expect(generated.webhookToken.length).toBeGreaterThanOrEqual(43);
    expect(generated.hasWebhookToken).toBe(true);
    const reread = await context.request({ method: 'GET', path: '/v1/payments/connection', token: ownerToken });
    expect(JSON.stringify(reread.body)).not.toContain(generated.webhookToken);
    const hold = await placeHold();
    expect((await send({ body: notice({ hold, event: 'PAYMENT_RECEIVED' }), token: WEBHOOK_TOKEN, ip: 'rotated-ip' })).status).toBe(401);
    expect((await send({ body: notice({ hold, event: 'PAYMENT_RECEIVED' }), token: generated.webhookToken, ip: 'rotated-ip' })).status).toBe(200);
    const audits = await database.select().from(auditEvents).where(and(eq(auditEvents.tenantId, tenantId), eq(auditEvents.action, 'payment_connection.webhook_token_generated')));
    expect(audits).toHaveLength(1);
    expect(audits[0]?.actorId).toBeTruthy();
    expect(JSON.stringify(audits[0])).not.toContain(generated.webhookToken);
    await connect({ token: ownerToken, webhookToken: WEBHOOK_TOKEN });
  });

  test('without a connection there is nothing to generate for', async () => {
    const other = await ownerTokenOfNewCompany('empresa-sem-conexao');
    expect((await context.request({ method: 'POST', path: '/v1/payments/connection/webhook-token', token: other.token })).status).toBe(409);
  });
});

const transitionsOf = async (reservationId: string, to: string) => (await database.select().from(auditEvents)
  .where(and(eq(auditEvents.targetId, reservationId), eq(auditEvents.action, 'reservation.status_changed'), sql`${auditEvents.metadata}->>'to' = ${to}`)));

// Owner decision 2026-12-03: approved is not cleared. The card's PAYMENT_CONFIRMED only parks the reservation; the PAYMENT_RECEIVED confirms it.
async function placeCollidingHold(dates: { checkIn: string; checkOut: string }): Promise<number> {
  counter += 1;
  return (await context.request({
    method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: `webhook-site-${counter}`,
    body: { kind: 'lodging', packageId, guestName: GUEST_NAME, guestPhone: `00966${String(counter).padStart(6, '0')}`, guestEmail: `baixa${counter}@example.invalid`, ...dates, guests: 2, notes: '', guestCpf: buildValidCpf(700 + counter), acceptsPrivacy: true, paymentMethod: 'pix' },
  })).status;
}

describe('approved is not cleared: payment_confirming (owner decision 2026-12-03)', () => {
  test('PAYMENT_CONFIRMED moves the hold to payment_confirming: audited, timers stopped, dates blocked even past the deadline, team told, charge approved', async () => {
    const hold = await placeHold();
    expect((await sendOk(hold, 'PAYMENT_CONFIRMED')).status).toBe(200);
    await runWorker();
    expect((await rowOf(hold.reservationId))?.status).toBe('payment_confirming');
    expect((await chargeOf(hold.reservationId))?.status).toBe('approved');
    expect((await transitionsOf(hold.reservationId, 'payment_confirming'))[0]?.metadata).toMatchObject({ from: 'awaiting_payment', to: 'payment_confirming', origin: 'asaas' });
    expect(await transitionsOf(hold.reservationId, 'confirmed')).toHaveLength(0);
    expect((await jobOfKind(hold.reservationId, 'expire_hold'))?.status).toBe('cancelled');
    expect((await waitForNotice(`Pagamento aprovado, aguardando compensação · ${hold.code}`)).title).toContain(hold.code);
    await database.update(reservations).set({ holdExpiresAt: sql`now() - interval '1 hour'` }).where(eq(reservations.id, hold.reservationId));
    await runWorker();
    expect((await rowOf(hold.reservationId))?.status).toBe('payment_confirming');
    expect(await placeCollidingHold(hold.dates)).not.toBe(201);
    expect((await rowOf(hold.reservationId))?.status).toBe('payment_confirming');
  });

  test('PAYMENT_RECEIVED after it confirms the reservation, once, from payment_confirming', async () => {
    const hold = await placeHold();
    await sendOk(hold, 'PAYMENT_CONFIRMED');
    await runWorker();
    const stateOf = async (): Promise<string> => dataOf<{ state: string }>((await context.request({ method: 'GET', path: `/v1/reservations/${hold.reservationId}/payment`, token: ownerToken })).body).state;
    expect(await stateOf()).toBe('clearing');
    await sendOk(hold, 'PAYMENT_RECEIVED');
    await runWorker();
    expect(await stateOf()).toBe('paid');
    expect((await rowOf(hold.reservationId))?.status).toBe('confirmed');
    expect((await transitionsOf(hold.reservationId, 'confirmed'))).toHaveLength(1);
    expect((await transitionsOf(hold.reservationId, 'confirmed'))[0]?.metadata).toMatchObject({ from: 'payment_confirming', origin: 'asaas' });
    expect((await waitForNotice(`Pagamento recebido · ${hold.code}`)).title).toContain(hold.code);
  });

  test('a Pix paid straight as PAYMENT_RECEIVED confirms from awaiting_payment, and a late PAYMENT_CONFIRMED changes nothing', async () => {
    const hold = await placeHold();
    await sendOk(hold, 'PAYMENT_RECEIVED');
    await runWorker();
    expect((await rowOf(hold.reservationId))?.status).toBe('confirmed');
    expect((await transitionsOf(hold.reservationId, 'confirmed'))[0]?.metadata).toMatchObject({ from: 'awaiting_payment' });
    await sendOk(hold, 'PAYMENT_CONFIRMED');
    await runWorker();
    expect((await rowOf(hold.reservationId))?.status).toBe('confirmed');
    expect(await transitionsOf(hold.reservationId, 'payment_confirming')).toHaveLength(0);
    expect(await transitionsOf(hold.reservationId, 'confirmed')).toHaveLength(1);
  });

  test('duplicate and repeated notices of both kinds leave one transition of each', async () => {
    const hold = await placeHold();
    await sendOk(hold, 'PAYMENT_CONFIRMED', 'evt_dup_confirmed');
    await sendOk(hold, 'PAYMENT_CONFIRMED', 'evt_dup_confirmed');
    await runWorker();
    await sendOk(hold, 'PAYMENT_CONFIRMED');
    await runWorker();
    expect(await transitionsOf(hold.reservationId, 'payment_confirming')).toHaveLength(1);
    await sendOk(hold, 'PAYMENT_RECEIVED', 'evt_dup_received');
    await sendOk(hold, 'PAYMENT_RECEIVED', 'evt_dup_received');
    await runWorker();
    await runWorker();
    expect(await transitionsOf(hold.reservationId, 'confirmed')).toHaveLength(1);
    expect((await rowOf(hold.reservationId))?.status).toBe('confirmed');
  });

  test('a PAYMENT_RECEIVED the account backs only as CONFIRMED is not believed: the reservation stays payment_confirming and the team is told', async () => {
    const hold = await placeHold();
    await sendOk(hold, 'PAYMENT_CONFIRMED');
    await runWorker();
    expect((await send({ body: notice({ hold, event: 'PAYMENT_RECEIVED' }), token: WEBHOOK_TOKEN })).status).toBe(200);
    await runWorker();
    expect((await rowOf(hold.reservationId))?.status).toBe('payment_confirming');
    expect(await transitionsOf(hold.reservationId, 'confirmed')).toHaveLength(0);
    expect((await waitForNotice(`Aviso de pagamento não confirmado no Asaas · ${hold.code}`)).title).toContain(hold.code);
  });

  test('RECEIVED_IN_CASH counts as cleared', async () => {
    const hold = await placeHold();
    await sendOk(hold, 'PAYMENT_CONFIRMED');
    await runWorker();
    fakeAsaas.markPaid(hold.paymentId, 'RECEIVED_IN_CASH');
    await send({ body: notice({ hold, event: 'PAYMENT_RECEIVED' }), token: WEBHOOK_TOKEN });
    await runWorker();
    expect((await rowOf(hold.reservationId))?.status).toBe('confirmed');
  });

  test('a refund or chargeback while payment_confirming: the charge records it, the reservation keeps its dates and the team is told to act', async () => {
    const hold = await placeHold();
    await sendOk(hold, 'PAYMENT_CONFIRMED');
    await runWorker();
    fakeAsaas.markPaid(hold.paymentId, 'REFUNDED');
    expect((await sendOk(hold, 'PAYMENT_REFUNDED')).status).toBe(200);
    await runWorker();
    expect((await chargeOf(hold.reservationId))?.status).toBe('refunded');
    expect((await rowOf(hold.reservationId))?.status).toBe('payment_confirming');
    expect((await waitForNotice(`Pagamento em confirmação foi estornado ou contestado · ${hold.code}`)).title).toContain(hold.code);
  });

  test('late payment (D1): approved after the hold expired and the dates are free, it comes back as payment_confirming; taken, it stays expired', async () => {
    const free = await placeHold();
    await expireByTimer(free);
    await runWorker();
    await sendOk(free, 'PAYMENT_CONFIRMED');
    await runWorker();
    expect((await rowOf(free.reservationId))?.status).toBe('payment_confirming');
    expect((await waitForNotice(`Pagamento tardio aprovado: reserva em confirmação · ${free.code}`)).title).toContain(free.code);
    const taken = await placeHold();
    await expireByTimer(taken);
    await runWorker();
    const taker = await placeHold(taken.dates);
    await sendOk(taken, 'PAYMENT_CONFIRMED');
    await runWorker();
    expect((await rowOf(taken.reservationId))?.status).toBe('expired');
    expect((await rowOf(taker.reservationId))?.status).toBe('awaiting_payment');
    expect((await waitForNotice(`Pagamento tardio: datas ocupadas · ${taken.code}`)).title).toContain(taken.code);
  });
});

describe('which approvals mean the money cleared', () => {
  test('only a local operation or a stored non-confirmed notice settles; an unknown id or another company never does', async () => {
    const hold = await placeHold();
    await sendOk(hold, 'PAYMENT_CONFIRMED', 'evt_lookup_confirmed');
    await runWorker();
    const charge = (await database.execute<{ id: string; provider: string }>(sql`SELECT id, provider FROM payment.charges WHERE reference = ${`reservation:${hold.reservationId}`}`))[0];
    const stored = { id: charge?.id ?? '', provider: charge?.provider ?? '', tenantKey: tenantId } as Parameters<ReturnType<typeof createSettledApprovalLookup>>[0]['charge'];
    const isSettled = createSettledApprovalLookup(database);
    expect(await isSettled({ charge: stored, eventId: `local:manual:${stored.id}` })).toBe(true);
    expect(await isSettled({ charge: stored, eventId: 'evt_never_stored' })).toBe(false);
    expect(await isSettled({ charge: stored, eventId: 'evt_lookup_confirmed' })).toBe(false);
    expect(await isSettled({ charge: { ...stored, tenantKey: 'another-company' }, eventId: 'evt_lookup_confirmed' })).toBe(false);
    await sendOk(hold, 'PAYMENT_RECEIVED', 'evt_lookup_received');
    await runWorker();
    expect(await isSettled({ charge: stored, eventId: 'evt_lookup_confirmed' })).toBe(true);
  });
});

describe('the balance of a pre-reservation paid by deposit (T3.4)', () => {
  type BalanceCharge = { id: string; provider_charge_id: string; purpose: string; kind: string; status: string; amount_cents: number };
  const balanceChargeOf = async (reservationId: string) => (await database.execute<BalanceCharge>(sql`SELECT id, provider_charge_id, purpose, kind, status, amount_cents FROM payment.charges WHERE reference = ${`reservation:${reservationId}`} AND purpose = 'balance'`))[0];

  test('the deposit confirms it: the reminder makes the balance charge and tells the guest; the payment only tells the team; nothing is overdue', async () => {
    const hold = await placeHold();
    await sendOk(hold);
    await runWorker();
    const confirmed = await rowOf(hold.reservationId);
    expect(confirmed?.status).toBe('confirmed');
    expect(confirmed?.balanceCents ?? 0).toBeGreaterThan(0);
    expect(await jobOfKind(hold.reservationId, 'remind_balance')).toBeDefined();
    expect(await jobOfKind(hold.reservationId, 'charge_balance')).toBeDefined();
    expect((await runJob(hold.reservationId, 'remind_balance')).status).toBe('done');
    const balance = await balanceChargeOf(hold.reservationId);
    expect(balance).toMatchObject({ purpose: 'balance', kind: 'pix', status: 'pending', amount_cents: confirmed?.balanceCents });
    const reminder = await waitForMail((mail) => mail.subject.includes(hold.code) && mail.subject.includes('Saldo'));
    expect(reminder.html).not.toContain('{{');
    const view = await context.request({ method: 'GET', path: `/v1/reservations/${hold.reservationId}/payment`, token: ownerToken });
    expect(dataOf<{ state: string }>(view.body).state).toBe('balance_due');
    // A repeated reminder makes no second charge.
    await context.application.reservationJobs.scheduler.schedule({ kind: 'remind_balance', tenantId, reservationId: hold.reservationId, runAt: new Date(), suffix: 'again' });
    await runWorker();
    expect((await database.execute(sql`SELECT id FROM payment.charges WHERE reference = ${`reservation:${hold.reservationId}`} AND purpose = 'balance'`)).length).toBe(1);
    const created = fakeAsaas.requests.filter((request) => request.method === 'POST' && request.path === '/payments').at(-1)?.body ?? {};
    const balanceHold: Hold = { ...hold, paymentId: balance?.provider_charge_id ?? '', externalReference: String(created['externalReference']), depositCents: confirmed?.balanceCents ?? 0 };
    await sendOk(balanceHold);
    await runWorker();
    expect((await balanceChargeOf(hold.reservationId))?.status).toBe('approved');
    expect((await rowOf(hold.reservationId))?.status).toBe('confirmed');
    expect((await waitForNotice(`Saldo recebido · ${hold.code}`)).title).toContain(hold.code);
    expect((await runJob(hold.reservationId, 'charge_balance')).status).toBe('done');
    await settleMail();
    expect((await noticesOf(ownerToken)).filter((candidate) => candidate.title.includes(`Saldo vencido · ${hold.code}`))).toHaveLength(0);
  });

  test('due date passed without payment: the team is told the balance is overdue and the reservation stays confirmed', async () => {
    const hold = await placeHold();
    await sendOk(hold);
    await runWorker();
    expect((await runJob(hold.reservationId, 'charge_balance')).status).toBe('done');
    expect((await waitForNotice(`Saldo vencido · ${hold.code}`)).title).toContain(hold.code);
    expect((await rowOf(hold.reservationId))?.status).toBe('confirmed');
    expect((await balanceChargeOf(hold.reservationId))?.status).toBe('pending');
  });
});

describe('a refund needs two people (T3.7)', () => {
  type RefundView = { refunds: { id: string; status: string; amountCents?: number; amount?: { cents: number } }[]; status: string; refundedCents?: number };
  async function managerToken(): Promise<string> {
    const email = 'gerente-estorno@teste.local';
    const password = 'senha-forte-123';
    await context.request({ method: 'POST', path: '/v1/staff', token: ownerToken, body: { name: 'Gerente Estorno', email, role: 'manager', password } });
    const login = await context.request({ method: 'POST', path: '/v1/auth/login', body: { email, password }, ip: `login-${email}` });
    return dataOf<{ accessToken: string }>(login.body).accessToken;
  }

  test('the team proposes, the proposer cannot approve, the owner approves and sends; every step is in the reservation history', async () => {
    const hold = await placeHold();
    await sendOk(hold);
    await runWorker();
    const chargeId = (await database.execute<{ id: string }>(sql`SELECT id FROM payment.charges WHERE reference = ${`reservation:${hold.reservationId}`} AND purpose IN ('deposit', 'full')`))[0]?.id ?? '';
    const manager = await managerToken();
    const path = `/v1/payments/charges/${chargeId}/refunds`;
    expect((await context.request({ method: 'POST', path, token: manager, body: { amountCents: hold.depositCents + 1, reason: 'Hóspede cancelou', idempotencyKey: 'refund-too-much-01' } })).status).toBe(400);
    const proposed = await context.request({ method: 'POST', path, token: manager, body: { amountCents: 10_000, reason: 'Hóspede cancelou', idempotencyKey: 'refund-partial-01' } });
    expect(proposed.status).toBe(200);
    const refundId = dataOf<RefundView>(proposed.body).refunds[0]?.id ?? '';
    // The manager may not approve (owner only), and the owner may not approve a refund the owner proposed (checked by the module, below).
    expect((await context.request({ method: 'POST', path: `${path}/${refundId}/approve`, token: manager })).status).toBe(403);
    const approved = await context.request({ method: 'POST', path: `${path}/${refundId}/approve`, token: ownerToken });
    expect(approved.status).toBe(200);
    const sent = await context.request({ method: 'POST', path: `${path}/${refundId}/send`, token: ownerToken });
    expect(sent.status).toBe(200);
    expect(fakeAsaas.requests.some((request) => request.method === 'POST' && request.path === `/payments/${hold.paymentId}/refund`)).toBe(true);
    const steps = await database.execute<{ step: string }>(sql`SELECT metadata->>'step' AS step FROM audit_events WHERE target_id = ${hold.reservationId} AND action = 'reservation.refund_step' ORDER BY created_at`);
    expect(steps.map((row) => row.step)).toEqual(['proposed', 'approved', 'sent']);
    const own = await context.request({ method: 'POST', path, token: ownerToken, body: { amountCents: 5_000, reason: 'Ajuste', idempotencyKey: 'refund-owner-own-01' } });
    const ownRefundId = dataOf<RefundView>(own.body).refunds.find((refund) => refund.id !== refundId)?.id ?? '';
    expect((await context.request({ method: 'POST', path: `${path}/${ownRefundId}/approve`, token: ownerToken })).status).toBe(403);
    expect((await context.request({ method: 'POST', path: `/v1/payments/charges/${chargeId}/refunds/00000000-0000-4000-8000-000000000000/approve`, token: ownerToken })).status).toBe(404);
  });
});

describe('money taken at the front desk (T3.6)', () => {
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

  async function uploadReceipt(bytes: Uint8Array): Promise<Response | undefined> {
    const form = new FormData();
    form.append('file', new Blob([Buffer.from(bytes)], { type: 'image/png' }), 'comprovante.png');
    return context.application.router.handle(new Request('http://localhost/v1/payments/receipts', { method: 'POST', body: form, headers: { authorization: `Bearer ${ownerToken}` } }), 'ip');
  }

  test('a transfer with its receipt confirms the hold, takes the open Pix off, and the receipt opens only by a short signed link', async () => {
    const hold = await placeHold();
    const uploaded = await uploadReceipt(PNG);
    expect(uploaded?.status).toBe(200);
    const { objectKey } = ((await uploaded?.json()) as { data: { objectKey: string } }).data;
    expect(objectKey.startsWith(`tenants/${tenantId}/receipts/`)).toBe(true);
    const reference = `reservation:${hold.reservationId}`;
    const refused = await context.request({ method: 'POST', path: '/v1/payments/charges/desk', token: ownerToken, body: { reference, purpose: 'deposit', amountCents: hold.depositCents, method: 'pix' } });
    expect(refused.status).toBe(400);
    const recorded = await context.request({ method: 'POST', path: '/v1/payments/charges/desk', token: ownerToken, body: { reference, purpose: 'deposit', amountCents: hold.depositCents, method: 'transfer', receiptObjectKey: objectKey } });
    expect(recorded.status).toBe(200);
    const deskChargeId = dataOf<{ id: string; status: string }>(recorded.body).id;
    await runWorker();
    expect((await rowOf(hold.reservationId))?.status).toBe('confirmed');
    const statuses = await database.execute<{ provider: string; status: string }>(sql`SELECT provider, status FROM payment.charges WHERE reference = ${reference} ORDER BY created_at`);
    expect(statuses.map((row) => `${row.provider}:${row.status}`)).toEqual(['asaas:failed', 'manual:approved']);
    const link = await context.request({ method: 'GET', path: `/v1/payments/charges/${deskChargeId}/receipt-url`, token: ownerToken });
    const url = dataOf<{ url: string }>(link.body).url;
    const opened = await context.application.router.handle(new Request(`http://localhost${url}`), 'ip');
    expect(opened?.status).toBe(200);
    expect(opened?.headers.get('content-type')).toBe('image/png');
    expect((await context.application.router.handle(new Request(`http://localhost${url}x`), 'ip'))?.status).toBe(404);
    const history = await database.execute<{ method: string }>(sql`SELECT metadata->>'method' AS method FROM audit_events WHERE target_id = ${hold.reservationId} AND action = 'reservation.desk_payment'`);
    expect(history.map((row) => row.method)).toEqual(['transfer']);
  });
});

describe('guest e-mails of a paid pre-reservation', () => {
  const formatted = (cents: number): string => `R$ ${(cents / 100).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d),)/g, '.')}`;
  const textOf = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  const guestEmailOf = async (reservationId: string): Promise<string> => (await rowOf(reservationId))?.guestEmail ?? '';

  test('two settlements of one reservation at once queue one confirmation, and its password link is the one that works', async () => {
    const hold = await placeHold();
    const email = await guestEmailOf(hold.reservationId);
    const { mailService: mail } = context.application.services;
    const send = () => mail.sendGuestReservationMailOrThrow({
      tenantId, reservationId: hold.reservationId, templateKey: MAIL_TEMPLATE_KEY.GUEST_RESERVATION_CONFIRMED, dedupeSuffix: 'confirmed-race', buttons: 'location',
    });
    const issued = () => database.execute<{ total: number }>(sql`SELECT count(*)::int AS total FROM auth_tokens WHERE kind = 'guest_password_setup'`).then((rows) => rows[0]?.total ?? 0);
    const before = await issued();
    // The second settlement arrives once the first has issued its link but not yet queued the mail: the worst moment.
    const first = send();
    const deadline = Date.now() + 5_000;
    while (await issued() === before && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 2));
    await Promise.all([first, send()]);
    const confirmed = await waitForMail((candidate) => candidate.toAddress === email && candidate.subject.includes(`Reserva ${hold.code} confirmada`));
    await settleMail();
    expect((await listOutbox()).filter((candidate) => candidate.toAddress === email && candidate.subject.includes(`Reserva ${hold.code} confirmada`)).length).toBe(1);
    const token = /token=([A-Za-z0-9_-]+)/.exec(confirmed.html)?.[1] ?? '';
    const response = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests/password-reset/confirm`, ip: `race-${hold.code}`, body: { token, password: 'Senha-Nova-2033!' } });
    expect(response.status).toBe(204);
  });

  test('the request says what to pay and until when; the cleared payment sends "payment received" once and the confirmation brings the link to create the password', async () => {
    const hold = await placeHold();
    const email = await guestEmailOf(hold.reservationId);
    const request = await waitForMail((mail) => mail.toAddress === email && mail.subject.includes(`Recebemos seu pedido de reserva ${hold.code}`));
    expect(textOf(request.html)).toContain('A pagar agora');
    expect(textOf(request.html)).toContain(formatted(hold.depositCents));
    await sendOk(hold);
    await runWorker();
    await sendOk(hold);
    await runWorker();
    const received = await waitForMail((mail) => mail.toAddress === email && mail.subject.includes(`Pagamento recebido da reserva ${hold.code}`));
    expect(textOf(received.html)).toContain('Valor pago');
    expect(textOf(received.html)).toContain(formatted(hold.depositCents));
    expect(textOf(received.html)).toContain('Saldo restante');
    const confirmed = await waitForMail((mail) => mail.toAddress === email && mail.subject.includes(`Reserva ${hold.code} confirmada`));
    expect(confirmed.html).toContain('Criar minha senha');
    expect(confirmed.html).toMatch(/redefinir-senha\?token=[A-Za-z0-9_-]+&amp;acao=criar/);
    await settleMail();
    expect((await listOutbox()).filter((mail) => mail.toAddress === email && mail.subject.includes('Pagamento recebido')).length).toBe(1);
    const token = /token=([A-Za-z0-9_-]+)/.exec(confirmed.html)?.[1] ?? '';
    const stored = await database.execute<{ kind: string; token_hash: string }>(sql`SELECT kind, token_hash FROM auth_tokens WHERE kind = 'guest_password_setup' ORDER BY created_at DESC LIMIT 1`);
    expect(stored[0]?.token_hash).not.toBe(token);
    const setPassword = (value: string) => context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests/password-reset/confirm`, ip: `setup-${hold.code}`, body: { token, password: value } });
    const first = await setPassword('Senha-Nova-2033!');
    expect(first.status).toBe(204);
    expect((await setPassword('Senha-Nova-2033!')).status).toBe(400);
    const login = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests/login`, ip: `setup-login-${hold.code}`, body: { identifier: email, password: 'Senha-Nova-2033!' } });
    expect(login.status).toBe(200);
  });

  test('an approved card waiting to clear already brings the link to create the password', async () => {
    const hold = await placeHold();
    const email = await guestEmailOf(hold.reservationId);
    await sendOk(hold, 'PAYMENT_CONFIRMED');
    await runWorker();
    expect((await rowOf(hold.reservationId))?.status).toBe('payment_confirming');
    const confirming = await waitForMail((mail) => mail.toAddress === email && mail.subject.includes(`Pagamento aprovado da reserva ${hold.code}`));
    expect(confirming.html).toContain('Criar minha senha');
    expect(confirming.html).toMatch(/redefinir-senha\?token=[A-Za-z0-9_-]+&amp;acao=criar/);
    const token = /token=([A-Za-z0-9_-]+)/.exec(confirming.html)?.[1] ?? '';
    const created = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests/password-reset/confirm`, ip: `confirming-${hold.code}`, body: { token, password: 'Senha-Nova-2033!' } });
    expect(created.status).toBe(204);
  });

  test('a new link is asked by e-mail or phone with the same answer for anyone; it replaces the old one', async () => {
    const hold = await placeHold();
    const email = await guestEmailOf(hold.reservationId);
    await sendOk(hold);
    await runWorker();
    const confirmed = await waitForMail((mail) => mail.toAddress === email && mail.subject.includes(`Reserva ${hold.code} confirmada`));
    const firstToken = /token=([A-Za-z0-9_-]+)/.exec(confirmed.html)?.[1] ?? '';
    const ask = (identifier: string, ip: string) => context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests/password-link/request`, ip, body: { identifier } });
    const known = await ask(email, `link-known-${hold.code}`);
    const unknown = await ask(`ninguem-${hold.code}@example.invalid`, `link-unknown-${hold.code}`);
    expect(known.status).toBe(202);
    expect(unknown.status).toBe(202);
    expect(known.body).toEqual(unknown.body);
    const fresh = await waitForMail((mail) => mail.toAddress === email && mail.html.includes('Criar minha senha') && !mail.html.includes(firstToken) && mail.subject.includes('senha'));
    const confirm = (token: string) => context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests/password-reset/confirm`, ip: `link-confirm-${hold.code}`, body: { token, password: 'Outra-Senha-2033!' } });
    expect((await confirm(firstToken)).status).toBe(400);
    expect((await confirm(/token=([A-Za-z0-9_-]+)/.exec(fresh.html)?.[1] ?? '')).status).toBe(204);
  });
});
