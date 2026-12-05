// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { JobRecord } from '@adatechnology/job-queue-contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { and, eq, inArray, sql } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { auditEvents, companyStripeConnections, reservations, tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';
import { MAIL_TEMPLATE_KEY } from '@/modules/mail/mail.constant';
import { createStaffUserModule } from '@/modules/staff/staffUserModule';
import { TenantsService } from '@/modules/tenants/tenants.service';
import { setLogSink } from '@/shared/logging/logger';

import { buildValidCpf } from './cpfFixture';
import { listOutbox, settleMail, waitForMail } from './mailSupport';
import { FAKE_STRIPE_PUBLISHABLE_KEY, FAKE_STRIPE_SECRET_KEY, FAKE_STRIPE_WEBHOOK_SECRET, startFakeStripe } from './fakeStripe';
import { buildExtraTenantParams, createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

setDefaultTimeout(60_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const OTHER_WEBHOOK_SECRET = 'whsec_another-company-secret-0123456789abcdef';
const GUEST_NAME = 'Hóspede Baixa Fictício';
const WEEKDAY_PRICING = { mode: 'weekday', weekdayPrices: [{ weekdays: [0, 1, 2, 3, 4], priceCents: 100_000 }, { weekdays: [5, 6], priceCents: 200_000 }] };
const MILLISECONDS_PER_DAY = 86_400_000;

type Hold = { readonly reservationId: string; readonly code: string; readonly paymentId: string; readonly depositCents: number; readonly dates: { checkIn: string; checkOut: string } };
type ChargeRow = { status: string; provider_payment_id: string | null };
type EventRow = { status: string; tenant_key: string; event_id: string; hooked_at: Date | null };
type Notice = { title: string };
// What happens at the account before the notice is sent; `none` sends a notice the account does not back.
type AccountChange = 'paid' | 'refunded' | 'disputed' | 'failed' | 'none';
const EVENT_TYPE_OF: Readonly<Record<AccountChange, string>> = { paid: 'payment_intent.succeeded', refunded: 'charge.refunded', disputed: 'charge.dispute.created', failed: 'payment_intent.payment_failed', none: 'payment_intent.succeeded' };

const fakeStripe = startFakeStripe();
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
const chargeOf = async (reservationId: string) => (await database.execute<ChargeRow>(sql`SELECT status, provider_payment_id FROM payment.charges WHERE reference = ${`reservation:${reservationId}`} AND purpose IN ('deposit', 'full') ORDER BY created_at`))[0];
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

// A pre-reservation with its charge already made (the right-away attempt): the PaymentIntent lives in the fake account.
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
  const charge = (await database.execute<{ provider_charge_id: string }>(sql`SELECT provider_charge_id FROM payment.charges WHERE reference = ${`reservation:${reservationId}`}`))[0];
  return { reservationId, code: body.code, paymentId: charge?.provider_charge_id ?? '', depositCents: body.hold.depositCents, dates };
}

function send(params: { readonly intentId: string; readonly type: string; readonly secret?: string; readonly company?: string; readonly ip?: string }) {
  eventCounter += 1;
  const event = fakeStripe.signedEvent({ id: `evt_fake_${eventCounter}_${Date.now()}`, type: params.type, intentId: params.intentId, ...(params.secret ? { secret: params.secret } : {}) });
  return context.request({ method: 'POST', path: `/v1/webhooks/payments/stripe/${params.company ?? tenantId}`, rawBody: event.rawBody, headers: { 'stripe-signature': event.signature, 'content-type': 'application/json' }, ip: params.ip ?? 'stripe-ip' });
}

// What a real change at the account looks like: the account changes first, then Stripe sends the signed notice (the provider reads the intent back while parsing it).
function sendOk(hold: Hold, change: AccountChange = 'paid', ip?: string) {
  if (change === 'paid') fakeStripe.pay(hold.paymentId);
  if (change === 'refunded') fakeStripe.refund(hold.paymentId);
  if (change === 'disputed') fakeStripe.dispute(hold.paymentId);
  if (change === 'failed') fakeStripe.fail(hold.paymentId);
  return send({ intentId: hold.paymentId, type: EVENT_TYPE_OF[change], ...(ip ? { ip } : {}) });
}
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

async function connect(params: { readonly token: string; readonly webhookSecret: string }): Promise<void> {
  expect((await context.request({ method: 'PUT', path: '/v1/payments/stripe-connection', token: params.token, body: { secretKey: FAKE_STRIPE_SECRET_KEY, publishableKey: FAKE_STRIPE_PUBLISHABLE_KEY, webhookSecret: params.webhookSecret } })).status).toBe(200);
  const tested = await context.request({ method: 'POST', path: '/v1/payments/stripe-connection/test', token: params.token });
  expect(dataOf<{ lastTestStatus: string }>(tested.body).lastTestStatus).toBe('valid');
}

type EventDetail = { id: string; status: string; attempts: number; last_error: string | null; hooked_at: Date | null };
// The provider names each notice by the intent and the status it read (`pi_…:approved`), so a repeat of the same change is one row.
const eventOf = async (hold: Hold, status = 'approved') => (await database.execute<EventDetail>(sql`SELECT id, status, attempts, last_error, hooked_at FROM payment.payment_webhook_events WHERE event_id = ${`${hold.paymentId}:${status}`}`))[0] as EventDetail;
const eventById = async (providerEventId: string) => (await database.execute<EventDetail>(sql`SELECT id, status, attempts, last_error, hooked_at FROM payment.payment_webhook_events WHERE event_id = ${providerEventId}`))[0] as EventDetail;
// The recovery waits longer after each try: the tests move the clock by moving the notices' last-try time back.
const ageEvents = () => database.execute(sql`UPDATE payment.payment_webhook_events SET processed_at = now() - interval '1 day', received_at = received_at - interval '1 day' WHERE tenant_key = ${tenantId}`);
const retryPending = async () => { await ageEvents(); return context.application.paymentWebhookRecovery.runOnce({ olderThanMs: 0 }); };

beforeAll(async () => {
  context = await createTestContext({ paymentProviderFetch: fakeStripe.fetch });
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
  fakeStripe.stop();
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

describe('fail-closed: no secret configured, no route for that company', () => {
  test('without a connection, with an unknown or malformed company: 404, nothing stored', async () => {
    expect((await send({ intentId: 'pi_fake_none', type: 'payment_intent.succeeded' })).status).toBe(404);
    expect((await send({ intentId: 'pi_fake_none', type: 'payment_intent.succeeded', company: '00000000-0000-4000-8000-000000000000' })).status).toBe(404);
    expect((await send({ intentId: 'pi_fake_none', type: 'payment_intent.succeeded', company: 'not-a-uuid' })).status).toBe(404);
    expect(await eventsOf(tenantId)).toHaveLength(0);
  });

  test('a connection saved without the webhook secret is also a 404 for that company', async () => {
    await connect({ token: ownerToken, webhookSecret: FAKE_STRIPE_WEBHOOK_SECRET });
    await database.update(companyStripeConnections).set({ sealedWebhookSecret: null }).where(eq(companyStripeConnections.tenantId, tenantId));
    expect((await send({ intentId: 'pi_fake_none', type: 'payment_intent.succeeded' })).status).toBe(404);
    await connect({ token: ownerToken, webhookSecret: FAKE_STRIPE_WEBHOOK_SECRET });
  });
});

describe('authentication of the notice', () => {
  test('a wrong secret and a missing signature are 401: nothing stored, reservation untouched', async () => {
    const hold = await placeHold();
    fakeStripe.pay(hold.paymentId);
    expect((await send({ intentId: hold.paymentId, type: 'payment_intent.succeeded', secret: 'whsec_somebody-else', ip: 'auth-1' })).status).toBe(401);
    const unsigned = await context.request({ method: 'POST', path: `/v1/webhooks/payments/stripe/${tenantId}`, rawBody: '{"id":"evt_x","type":"payment_intent.succeeded"}', headers: { 'content-type': 'application/json' }, ip: 'auth-1' });
    expect(unsigned.status).toBe(401);
    await runWorker();
    expect((await rowOf(hold.reservationId))?.status).toBe('awaiting_payment');
    expect((await eventsOf(tenantId)).filter((row) => row.event_id.startsWith(hold.paymentId))).toHaveLength(0);
  });

  test('guessing is rate limited per address, even with the right secret afterwards', async () => {
    const hold = await placeHold();
    let last = 0;
    for (let attempt = 0; attempt < 31; attempt += 1) last = (await send({ intentId: hold.paymentId, type: 'payment_intent.succeeded', secret: 'whsec_guess', ip: 'guesser' })).status;
    expect(last).toBe(429);
    expect((await sendOk(hold, 'paid', 'guesser')).status).toBe(429);
  });

  test('the Stripe API down while reading the notice is a 503 (Stripe sends it again), nothing stored', async () => {
    const hold = await placeHold();
    fakeStripe.pay(hold.paymentId);
    fakeStripe.setMode('down');
    const response = await send({ intentId: hold.paymentId, type: 'payment_intent.succeeded', ip: 'down-ip' });
    fakeStripe.setMode('ok');
    expect(response.status).toBe(503);
    expect(await eventOf(hold)).toBeUndefined();
  });
});

describe('payment settles the reservation in the worker, once', () => {
  test('the route only stores and answers; the worker confirms, audits with origin stripe and stops the timers', async () => {
    const hold = await placeHold();
    const response = await sendOk(hold);
    expect(response.status).toBe(200);
    expect(dataOf<{ received: boolean; duplicate: boolean }>(response.body)).toEqual({ received: true, duplicate: false });
    expect((await rowOf(hold.reservationId))?.status).toBe('awaiting_payment');
    expect((await chargeOf(hold.reservationId))?.status).toBe('pending');
    const webhookJob = (await context.application.reservationJobs.queue.listByReference({ type: 'payment-webhook-event', id: (await eventOf(hold)).id }))[0];
    expect(webhookJob).toMatchObject({ kind: 'payment.process-webhook-event', ownerRef: tenantId, status: 'pending' });
    expect(Object.keys(webhookJob?.payload ?? {})).toEqual(['eventId']);
    await runWorker();
    expect((await rowOf(hold.reservationId))?.status).toBe('confirmed');
    expect((await chargeOf(hold.reservationId))?.status).toBe('approved');
    expect(await confirmationsOf(hold.reservationId)).toBe(1);
    const audit = (await database.select().from(auditEvents).where(and(eq(auditEvents.targetId, hold.reservationId), sql`${auditEvents.metadata}->>'to' = 'confirmed'`)))[0];
    expect(audit).toMatchObject({ actorKind: 'system', actorId: null, metadata: { from: 'awaiting_payment', to: 'confirmed', origin: 'stripe' } });
    expect((await jobOfKind(hold.reservationId, 'expire_hold'))?.status).toBe('cancelled');
    expect((await jobOfKind(hold.reservationId, 'create_charge'))?.status).toBe('cancelled');
    expect((await eventOf(hold)).status).toBe('applied');
    expect((await waitForNotice(`Pagamento recebido · ${hold.code}`)).title).toContain(hold.code);
  });

  test('the same change notified twice (succeeded, then charge.succeeded-like repeats) confirms once', async () => {
    const hold = await placeHold();
    expect(dataOf<{ duplicate: boolean }>((await sendOk(hold)).body).duplicate).toBe(false);
    expect(dataOf<{ duplicate: boolean }>((await send({ intentId: hold.paymentId, type: 'payment_intent.succeeded' })).body).duplicate).toBe(true);
    await runWorker();
    await runWorker();
    expect(await confirmationsOf(hold.reservationId)).toBe(1);
    expect((await rowOf(hold.reservationId))?.status).toBe('confirmed');
  });

  test('two workers at once: one confirmation', async () => {
    const hold = await placeHold();
    await sendOk(hold);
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

  test('a card hold paid with Google Pay in the Stripe form confirms the same way', async () => {
    const hold = await placeHold(nextDates(), 'card');
    fakeStripe.pay(hold.paymentId, 'google_pay');
    expect((await send({ intentId: hold.paymentId, type: 'payment_intent.succeeded' })).status).toBe(200);
    await runWorker();
    expect((await rowOf(hold.reservationId))?.status).toBe('confirmed');
  });

  test('an expired Pix fails the charge and keeps the hold until its own deadline', async () => {
    const hold = await placeHold();
    expect((await sendOk(hold, 'failed')).status).toBe(200);
    await runWorker();
    expect((await chargeOf(hold.reservationId))?.status).toBe('failed');
    expect((await rowOf(hold.reservationId))?.status).toBe('awaiting_payment');
    expect((await jobOfKind(hold.reservationId, 'expire_hold'))?.status).toBe('pending');
    expect(await confirmationsOf(hold.reservationId)).toBe(0);
  });

  test('a refund or a chargeback is recorded on the charge and tells the team; the reservation is left alone', async () => {
    const hold = await placeHold();
    await sendOk(hold);
    await runWorker();
    expect((await sendOk(hold, 'refunded')).status).toBe(200);
    await runWorker();
    expect((await chargeOf(hold.reservationId))?.status).toBe('refunded');
    expect((await rowOf(hold.reservationId))?.status).toBe('confirmed');
    expect((await waitForNotice(`Estorno ou contestação de pagamento · ${hold.code}`)).title).toContain(hold.code);
    expect(await reversalsOf(hold.reservationId)).toEqual([{ origin: 'stripe', changes: [{ field: 'payment', from: 'approved', to: 'refunded' }] }]);
    const refundMail = await waitForMail((mail) => mail.subject.includes(hold.code) && mail.subject.includes('estornado'));
    expect(refundMail.html).not.toContain('{{');
    // The WhatsApp notice goes to the durable queue (sent only inside the 24-hour window, decided when it is sent); one per notice.
    const refundJobs = await database.execute<{ template_name: string }>(sql`SELECT template_name FROM whatsapp_outbound_jobs WHERE reservation_id = ${hold.reservationId} AND idempotency_key LIKE 'wa:payment-refunded:%'`);
    expect(refundJobs.map((job) => job.template_name)).toEqual(['aviso_estorno_pagamento']);
    const chargeback = await placeHold();
    await sendOk(chargeback);
    await runWorker();
    await sendOk(chargeback, 'disputed');
    await runWorker();
    expect((await chargeOf(chargeback.reservationId))?.status).toBe('chargeback');
    expect((await rowOf(chargeback.reservationId))?.status).toBe('confirmed');
    expect(await reversalsOf(chargeback.reservationId)).toEqual([{ origin: 'stripe', changes: [{ field: 'payment', from: 'approved', to: 'chargeback' }] }]);
    await settleMail();
    // The guest started the chargeback: no "your payment was refunded" e-mail.
    expect((await listOutbox()).filter((mail) => mail.subject.includes(chargeback.code) && mail.subject.includes('estornado'))).toHaveLength(0);
    expect(await database.execute(sql`SELECT id FROM whatsapp_outbound_jobs WHERE reservation_id = ${chargeback.reservationId} AND idempotency_key LIKE 'wa:payment-refunded:%'`)).toHaveLength(0);
  });
});

describe('the account has the last word on every payment', () => {
  test('a notice the account no longer backs when the worker runs settles nothing and tells the team; the real payment settles it on the retry', async () => {
    const hold = await placeHold();
    await sendOk(hold);
    fakeStripe.fail(hold.paymentId);
    await runWorker();
    expect((await rowOf(hold.reservationId))?.status).toBe('awaiting_payment');
    expect(await confirmationsOf(hold.reservationId)).toBe(0);
    expect(await eventOf(hold)).toMatchObject({ status: 'failed', hooked_at: null });
    expect((await chargeOf(hold.reservationId))?.status).toBe('pending');
    expect((await waitForNotice(`Aviso de pagamento não confirmado na Stripe · ${hold.code}`)).title).toContain(hold.code);
    fakeStripe.pay(hold.paymentId);
    expect(await retryPending()).toBeGreaterThan(0);
    expect((await rowOf(hold.reservationId))?.status).toBe('confirmed');
    expect(await confirmationsOf(hold.reservationId)).toBe(1);
    expect(await countNotices(`não confirmado na Stripe · ${hold.code}`)).toBe(1);
  });

  test('a signed "succeeded" for an intent that is not paid moves nothing', async () => {
    const hold = await placeHold();
    expect((await sendOk(hold, 'none')).status).toBe(200);
    await runWorker();
    expect((await chargeOf(hold.reservationId))?.status).toBe('pending');
    expect((await rowOf(hold.reservationId))?.status).toBe('awaiting_payment');
  });

  test('a payment received for less than the charge is not believed', async () => {
    const hold = await placeHold();
    fakeStripe.underpay(hold.paymentId, hold.depositCents - 100);
    await send({ intentId: hold.paymentId, type: 'payment_intent.succeeded' });
    await runWorker();
    expect((await rowOf(hold.reservationId))?.status).toBe('awaiting_payment');
    expect(await confirmationsOf(hold.reservationId)).toBe(0);
  });

  test('the account unreachable in the worker is a retry, not a verdict: no alert, nothing settled, and the next try settles it', async () => {
    const hold = await placeHold();
    await sendOk(hold);
    fakeStripe.setMode('down');
    await runWorker();
    fakeStripe.setMode('ok');
    expect((await rowOf(hold.reservationId))?.status).toBe('awaiting_payment');
    expect((await noticesOf(ownerToken)).some((candidate) => candidate.title.includes(`não confirmado na Stripe · ${hold.code}`))).toBe(false);
    expect(await retryPending()).toBeGreaterThan(0);
    expect((await rowOf(hold.reservationId))?.status).toBe('confirmed');
  });

  test('a refund notice the account takes back before the worker leaves the charge approved and tells the team once', async () => {
    const hold = await placeHold();
    await sendOk(hold);
    await runWorker();
    await sendOk(hold, 'refunded');
    const intent = fakeStripe.intent(hold.paymentId);
    if (intent?.latest_charge) intent.latest_charge = { ...intent.latest_charge, amount_refunded: 0, refunded: false };
    await runWorker();
    expect((await chargeOf(hold.reservationId))?.status).toBe('approved');
    expect(await countNotices(`Aviso de estorno ou falha não confirmado na Stripe · ${hold.code}`)).toBe(1);
  });
});

const eventsRoute = (path: string) => `/v1/payments/webhook-events${path}`;
const ownerPost = (path: string, body?: unknown, token = ownerToken) => context.request({ method: 'POST', path: eventsRoute(path), token, ...(body === undefined ? {} : { body }) });
const countNotices = async (titlePart: string) => (await noticesOf(ownerToken)).filter((candidate) => candidate.title.includes(titlePart)).length;
const GIVEN_UP_TITLE = 'Um aviso de pagamento não pôde ser processado';

// A notice no charge of this company answers to (a payment the system never created, at the same account).
async function sendStranger(): Promise<string> {
  const intentId = fakeStripe.stranger();
  expect((await send({ intentId, type: 'payment_intent.succeeded' })).status).toBe(200);
  await runWorker();
  return `${intentId}:approved`;
}

// A notice the account does not back (yet) when the worker reads it: the reservation is not updated.
async function sendUnconfirmed(): Promise<{ readonly hold: Hold; readonly providerEventId: string }> {
  const hold = await placeHold();
  expect((await sendOk(hold)).status).toBe(200);
  fakeStripe.fail(hold.paymentId);
  await runWorker();
  return { hold, providerEventId: `${hold.paymentId}:approved` };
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
    fakeStripe.underpay(hold.paymentId, hold.depositCents - 100);
    expect((await send({ intentId: hold.paymentId, type: 'payment_intent.succeeded' })).status).toBe(200);
    await runWorker();
    const stored = await eventOf(hold);
    expect(stored.status).toBe('failed');
    await retryPending();
    expect((await eventOf(hold)).attempts).toBe(stored.attempts);
    const listed = dataOf<{ id: string; state: string; reason: string; isGivenUp: boolean; canReprocess: boolean }[]>((await context.request({ method: 'GET', path: eventsRoute(''), token: ownerToken })).body);
    const item = listed.find((candidate) => candidate.id === stored.id);
    expect(item).toMatchObject({ isGivenUp: true, canReprocess: true });
    expect(item?.reason).toContain('valor');
  });

  test('a reservation update that keeps failing is capped too: one alert, then it stays for a person', async () => {
    const { hold, providerEventId } = await sendUnconfirmed();
    expect(await countNotices(`não confirmado na Stripe · ${hold.code}`)).toBe(1);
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
    fakeStripe.pay(hold.paymentId);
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
    fakeStripe.pay(paid.hold.paymentId);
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
  test("a notice signed for another company's address cannot settle this company's reservation", async () => {
    const other = await ownerTokenOfNewCompany('empresa-baixa-b');
    await connect({ token: other.token, webhookSecret: OTHER_WEBHOOK_SECRET });
    const hold = await placeHold();
    fakeStripe.pay(hold.paymentId);
    expect((await send({ intentId: hold.paymentId, type: 'payment_intent.succeeded', company: other.companyId, ip: 'cross-ip' })).status).toBe(401);
    expect((await send({ intentId: hold.paymentId, type: 'payment_intent.succeeded', secret: OTHER_WEBHOOK_SECRET, ip: 'cross-ip-2' })).status).toBe(401);
    // Signed right for the other company: it lands there, where no charge answers to it.
    expect((await send({ intentId: hold.paymentId, type: 'payment_intent.succeeded', secret: OTHER_WEBHOOK_SECRET, company: other.companyId, ip: 'cross-ip-3' })).status).toBe(200);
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
  const cancelsOf = (intentId: string) => fakeStripe.countOf('POST', `/v1/payment_intents/${intentId}/cancel`);

  test('hold expiry cancels the charge through the queue, once, and the guest has nothing left to pay', async () => {
    const hold = await placeHold();
    fakeStripe.clear();
    await expireByTimer(hold);
    const cancelJob = await jobOfKind(hold.reservationId, 'cancel_charge');
    expect(cancelJob).toMatchObject({ ownerRef: tenantId, payload: { tenantId, reservationId: hold.reservationId } });
    await runWorker();
    expect((await jobOfKind(hold.reservationId, 'cancel_charge'))?.status).toBe('done');
    expect(cancelsOf(hold.paymentId)).toBe(1);
    expect(fakeStripe.intent(hold.paymentId)?.status).toBe('canceled');
    expect((await chargeOf(hold.reservationId))?.status).toBe('failed');
    await runJob(hold.reservationId, 'cancel_charge');
    expect(cancelsOf(hold.paymentId)).toBe(1);
  });

  test('the team cancelling the hold does the same; a charge paid meanwhile is left to the webhook', async () => {
    const hold = await placeHold();
    fakeStripe.clear();
    expect((await context.request({ method: 'POST', path: `/v1/reservations/${hold.reservationId}/status`, token: ownerToken, body: { status: 'cancelled', note: 'desistiu' } })).status).toBe(200);
    await runWorker();
    expect(cancelsOf(hold.paymentId)).toBe(1);
    const paid = await placeHold();
    fakeStripe.pay(paid.paymentId);
    await context.request({ method: 'POST', path: `/v1/reservations/${paid.reservationId}/status`, token: ownerToken, body: { status: 'cancelled', note: '' } });
    await runWorker();
    expect(fakeStripe.intent(paid.paymentId)?.status).toBe('succeeded');
    expect((await chargeOf(paid.reservationId))?.status).not.toBe('approved');
  });

  test('a company that never connected a provider gets no cancel job when a hold expires', async () => {
    const [savedConnection] = await database.select().from(companyStripeConnections).where(eq(companyStripeConnections.tenantId, tenantId));
    await database.delete(companyStripeConnections).where(eq(companyStripeConnections.tenantId, tenantId));
    const placed = await context.application.services.placeHold.holdOrRequest({
      tenantId, channel: 'panel', ip: '127.0.0.1',
      input: { kind: 'lodging', packageId, guestName: GUEST_NAME, guestPhone: '00966777001', guestEmail: null, ...nextDates(), guests: 2, adults: 2, children: 0, childrenAges: [], notes: '' },
    });
    const reservationId = placed.reservation.id;
    await database.update(reservations).set({ holdExpiresAt: sql`now() - interval '1 hour'` }).where(eq(reservations.id, reservationId));
    await runJob(reservationId, 'expire_hold');
    expect((await jobsOf(reservationId)).map((job) => job.kind)).toEqual(['expire_hold']);
    if (savedConnection) await database.insert(companyStripeConnections).values(savedConnection);
  });
});

describe('late payment (D1): payment after the hold expired', () => {
  test('dates still free: the reservation comes back confirmed, audited with the origin, and the team is told', async () => {
    const hold = await placeHold();
    await expireByTimer(hold);
    // Paid in the gap between the expiry and the cancel job: Stripe refuses to cancel a succeeded intent and the webhook decides.
    fakeStripe.pay(hold.paymentId);
    await runWorker();
    await send({ intentId: hold.paymentId, type: 'payment_intent.succeeded' });
    await runWorker();
    expect((await rowOf(hold.reservationId))?.status).toBe('confirmed');
    expect((await chargeOf(hold.reservationId))?.status).toBe('approved');
    const audit = (await database.select().from(auditEvents).where(and(eq(auditEvents.targetId, hold.reservationId), sql`${auditEvents.metadata}->>'to' = 'confirmed'`)))[0];
    expect(audit?.metadata).toMatchObject({ from: 'expired', to: 'confirmed', origin: 'stripe' });
    expect((await waitForNotice(`Pagamento tardio: reserva reaberta · ${hold.code}`)).title).toContain(hold.code);
  });

  test('dates taken meanwhile: the reservation stays expired, the payment is recorded, the team is told to refund or move the guest', async () => {
    const hold = await placeHold();
    await expireByTimer(hold);
    fakeStripe.pay(hold.paymentId);
    await runWorker();
    const taker = await placeHold(hold.dates);
    expect((await rowOf(taker.reservationId))?.status).toBe('awaiting_payment');
    expect((await send({ intentId: hold.paymentId, type: 'payment_intent.succeeded' })).status).toBe(200);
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
    fakeStripe.pay(hold.paymentId);
    await context.request({ method: 'POST', path: `/v1/reservations/${hold.reservationId}/status`, token: ownerToken, body: { status: 'cancelled', note: '' } });
    await runWorker();
    await send({ intentId: hold.paymentId, type: 'payment_intent.succeeded' });
    await runWorker();
    expect((await rowOf(hold.reservationId))?.status).toBe('cancelled');
    expect((await waitForNotice(`Dinheiro compensado numa reserva encerrada · ${hold.code}`)).title).toContain(hold.code);
  });
});

describe('ids only: nothing personal reaches a log line or a job', () => {
  test('the whole webhook and settlement path leaves no guest data, secret or key in logs or job payloads', async () => {
    const lines: string[] = [];
    setLogSink((line) => lines.push(line));
    const hold = await placeHold();
    await send({ intentId: hold.paymentId, type: 'payment_intent.succeeded', secret: 'whsec_wrong', ip: 'log-ip' });
    await sendOk(hold);
    await runWorker();
    setLogSink(undefined);
    const text = lines.join('\n');
    for (const secret of [FAKE_STRIPE_WEBHOOK_SECRET, FAKE_STRIPE_SECRET_KEY, GUEST_NAME, `baixa${counter}@example.invalid`, '_secret_fake']) expect(text).not.toContain(secret);
    expect(text).toContain('approved charge settled');
    const jobs = await database.execute<{ payload: unknown }>(sql`SELECT payload FROM job_queue.jobs WHERE kind = 'payment.process-webhook-event' AND owner_ref = ${tenantId}`);
    for (const job of jobs) expect(Object.keys(job.payload as Record<string, unknown>)).toEqual(['eventId']);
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
    const balanceHold: Hold = { ...hold, paymentId: balance?.provider_charge_id ?? '', depositCents: confirmed?.balanceCents ?? 0 };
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
    expect(fakeStripe.lastBodyOf('/v1/refunds')?.get('payment_intent')).toBe(hold.paymentId);
    expect(fakeStripe.lastBodyOf('/v1/refunds')?.get('amount')).toBe('10000');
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
    expect(statuses.map((row) => `${row.provider}:${row.status}`)).toEqual(['stripe:failed', 'manual:approved']);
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
