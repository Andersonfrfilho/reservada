// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { JobRecord } from '@adatechnology/job-queue-contracts';
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq, sql } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { companyStripeConnections, reservations, tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { BOLETO_ISSUED_NOTICE, createBoletoIssuedSender } from '@/modules/whatsapp/guestBoletoWhatsApp';
import { PlaceHoldService } from '@/modules/reservations/placeHold.service';
import { PackagesService } from '@/modules/catalog/packages.service';
import type { GuestPaymentView, StaffPaymentView } from '@/modules/payments/reservationCharge.types';
import { createStaffUserModule } from '@/modules/staff/staffUserModule';
import { TenantsService } from '@/modules/tenants/tenants.service';
import { setLogSink } from '@/shared/logging/logger';

import { buildValidCpf } from './cpfFixture';
import { connectFakeStripe, FAKE_STRIPE_3DS_METHOD, FAKE_STRIPE_BOLETO_NUMBER, FAKE_STRIPE_PIX_DATA, FAKE_STRIPE_PUBLISHABLE_KEY, FAKE_STRIPE_REFUSED_METHOD, FAKE_STRIPE_SECRET_KEY, FAKE_STRIPE_WEBHOOK_SECRET, startFakeStripe } from './fakeStripe';
import { buildExtraTenantParams, createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, signUpGuest, type TestContext } from './testApplication';

setDefaultTimeout(60_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const GUEST_NAME = 'Hóspede Cobrança Fictício';
const WEEKDAY_PRICING = { mode: 'weekday', weekdayPrices: [{ weekdays: [0, 1, 2, 3, 4], priceCents: 100_000 }, { weekdays: [5, 6], priceCents: 200_000 }] };
const MILLISECONDS_PER_DAY = 86_400_000;

type HoldResponse = { code: string; status: string; hold: { depositCents: number; totalCents: number } | null; payment?: GuestPaymentView };
type ChargeRow = { tenant_key: string; reference: string; purpose: string; kind: string; amount_cents: number; status: string; idempotency_key: string; provider_charge_id: string | null };

const fakeStripe = startFakeStripe();
const INTENTS = '/v1/payment_intents';
let context: TestContext;
let ownerToken = '';
let tenantId = '';
let packageId = '';
let counter = 0;
let dayCursor = 0;

const jobsOf = (reservationId: string) => context.application.reservationJobs.queue.listByReference({ type: 'reservation', id: reservationId });
const chargeJobOf = async (reservationId: string): Promise<JobRecord> => {
  const job = (await jobsOf(reservationId)).find((candidate) => candidate.kind === 'create_charge');
  if (!job) throw new Error('no create_charge job');
  return job;
};
const chargesOf = (reservationId: string) => database.execute<ChargeRow>(sql`SELECT * FROM payment.charges WHERE reference = ${`reservation:${reservationId}`} ORDER BY created_at`);
const rowOf = async (reservationId: string) => (await database.select().from(reservations).where(eq(reservations.id, reservationId)))[0];
const idOfCode = async (code: string) => (await database.select({ id: reservations.id }).from(reservations).where(eq(reservations.code, code)))[0]?.id ?? '';

function nextDates(): { checkIn: string; checkOut: string } {
  dayCursor += 1;
  const start = new Date(Date.UTC(2032, 0, 1) + dayCursor * 3 * MILLISECONDS_PER_DAY);
  return { checkIn: start.toISOString().slice(0, 10), checkOut: new Date(start.getTime() + 2 * MILLISECONDS_PER_DAY).toISOString().slice(0, 10) };
}

function siteHold(params: { readonly method?: string; readonly cookie?: string; readonly dates?: { checkIn: string; checkOut: string }; readonly slug?: string } = {}) {
  counter += 1;
  return context.request({
    method: 'POST', path: `/v1/public/${params.slug ?? SLUG}/reservation-requests`, ip: `charge-site-${counter}`, ...(params.cookie ? { headers: { cookie: params.cookie } } : {}),
    body: {
      kind: 'lodging', packageId, guestName: GUEST_NAME, guestPhone: `00977${String(counter).padStart(6, '0')}`, guestEmail: `cobranca${counter}@example.invalid`, ...(params.dates ?? nextDates()),
      guests: 2, notes: '', guestCpf: buildValidCpf(500 + counter), acceptsPrivacy: true, ...(params.method ? { paymentMethod: params.method } : {}),
    },
  });
}

// The panel and the robot place holds without a CPF: nothing to give the provider but the name.
function panelHold(method?: string) {
  counter += 1;
  return context.application.services.placeHold.holdOrRequest({
    tenantId, channel: 'panel', ip: '127.0.0.1', ...(method ? { paymentMethod: method as 'pix' | 'card' | 'boleto' } : {}),
    input: { kind: 'lodging', packageId, guestName: GUEST_NAME, guestPhone: `00978${String(counter).padStart(6, '0')}`, guestEmail: null, ...nextDates(), guests: 2, adults: 2, children: 0, childrenAges: [], notes: '' },
  });
}

async function holdOf(response: Awaited<ReturnType<typeof siteHold>>): Promise<{ body: HoldResponse; reservationId: string }> {
  expect(response.status).toBe(201);
  const body = dataOf<HoldResponse>(response.body);
  return { body, reservationId: await idOfCode(body.code) };
}

// What the worker does when the timer comes due: the job runs through the real queue (retry, backoff and failure included).
async function runChargeJob(reservationId: string): Promise<JobRecord> {
  const job = await chargeJobOf(reservationId);
  await context.application.reservationJobs.queue.reschedule({ idempotencyKey: job.idempotencyKey, runAt: new Date() });
  await context.application.reservationJobs.worker.runOnce();
  return chargeJobOf(reservationId);
}

async function tokenOfNewOwner(slug: string): Promise<string> {
  const other = await new TenantsService(database).create(buildExtraTenantParams(slug));
  const email = `dono-${slug}@teste.local`;
  await context.application.services.staffUsersService.createInitialOwner({ tenantId: other.id, name: 'Dono de outra empresa', email, password: 'senha-forte-123', ip: '127.0.0.1' });
  const userModule = await createStaffUserModule({ database, environment });
  return (await userModule.useCases.authenticateLocal.execute({ email, password: 'senha-forte-123', companyId: other.id, ipAddress: '127.0.0.1' })).accessToken;
}

async function connectStripe(): Promise<void> {
  await connectFakeStripe({ request: context.request, ownerToken });
}

const setConnection = (values: Partial<typeof companyStripeConnections.$inferInsert>) => database.update(companyStripeConnections).set(values).where(eq(companyStripeConnections.tenantId, tenantId));

beforeAll(async () => {
  context = await createTestContext({ paymentProviderFetch: fakeStripe.fetch });
  ownerToken = await context.loginAsOwner();
  tenantId = (await database.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, SLUG)))[0]?.id ?? '';
  packageId = (await new PackagesService(createReservadaCatalogModule(database)).create({
    tenantId, input: { category: 'lodging', name: 'Chalé da cobrança', priceCents: null, priceNote: '', includes: '', capacity: '', notes: '', position: 0, isPaused: false },
  })).id;
  const rules = await context.request({ method: 'PUT', path: `/v1/package-rules/${packageId}`, token: ownerToken, body: { details: { pricing: WEEKDAY_PRICING }, resourceIds: [], holdsCheckoutDay: false } });
  expect(rules.status).toBe(204);
  expect((await context.request({ method: 'PUT', path: '/v1/company/booking-rules', token: ownerToken, body: { isPrepaidBookingEnabled: true, pixDiscountPercent: 0, paymentPlan: 'deposit' } })).status).toBe(200);
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  fakeStripe.stop();
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

describe('a company without a tested connection: the hold is exactly what it was', () => {
  test('no connection: no charge, no job, no payment field, no call to the provider', async () => {
    const placed = await panelHold();
    expect(placed.isHold).toBe(true);
    expect(placed).not.toHaveProperty('payment');
    const reservationId = placed.reservation.id;
    expect((await jobsOf(reservationId)).map((job) => job.kind)).toEqual(['expire_hold']);
    expect(await chargesOf(reservationId)).toHaveLength(0);
    const response = await holdOf(await siteHold());
    expect(response.body.payment).toBeUndefined();
    expect(response.body.status).toBe('awaiting_payment');
    expect(fakeStripe.requests).toHaveLength(0);
  });

  test('a saved but untested connection, a refused one, or a tested one without the webhook secret does not charge either', async () => {
    expect((await context.request({ method: 'PUT', path: '/v1/payments/stripe-connection', token: ownerToken, body: { secretKey: FAKE_STRIPE_SECRET_KEY, publishableKey: FAKE_STRIPE_PUBLISHABLE_KEY, webhookSecret: FAKE_STRIPE_WEBHOOK_SECRET } })).status).toBe(200);
    const untested = await holdOf(await siteHold({ method: 'pix' }));
    expect(untested.body.payment).toBeUndefined();
    expect((await jobsOf(untested.reservationId)).map((job) => job.kind)).toEqual(['expire_hold']);
    await setConnection({ lastTestStatus: 'rejected' });
    const rejected = await holdOf(await siteHold({ method: 'pix' }));
    expect(rejected.body.payment).toBeUndefined();
    expect(await chargesOf(rejected.reservationId)).toHaveLength(0);
    await setConnection({ lastTestStatus: 'valid', sealedWebhookSecret: null });
    const withoutToken = await holdOf(await siteHold({ method: 'pix' }));
    expect(withoutToken.body.payment).toBeUndefined();
    expect(await chargesOf(withoutToken.reservationId)).toHaveLength(0);
    expect(fakeStripe.requests).toHaveLength(0);
  });
});

describe('a company with a tested connection and paid reservations', () => {
  beforeAll(async () => { await connectStripe(); });

  test('Pix: the deposit charge is born with the hold; the response carries only what the guest needs to pay', async () => {
    fakeStripe.clear();
    const { body, reservationId } = await holdOf(await siteHold({ method: 'pix' }));
    expect(body.status).toBe('awaiting_payment');
    expect(body.payment?.state).toBe('ready');
    const [charge] = body.payment?.charges ?? [];
    expect(charge).toMatchObject({ purpose: 'deposit', kind: 'pix', status: 'pending', amountCents: body.hold?.depositCents, currency: 'BRL', pix: { copyPaste: FAKE_STRIPE_PIX_DATA }, paymentUrl: null, boleto: null });
    expect(charge?.dueAt).toBeTruthy();
    expect(Object.keys(charge ?? {}).sort()).toEqual(['amountCents', 'boleto', 'currency', 'dueAt', 'embedded', 'installmentOptions', 'kind', 'paymentUrl', 'pix', 'pixDiscountCents', 'pixOffer', 'provider', 'purpose', 'status']);
    const text = JSON.stringify(body);
    for (const secret of ['pi_fake', '_secret_fake', 'idempotency', 'tenantKey', 'providerCharge', reservationId, tenantId, FAKE_STRIPE_SECRET_KEY]) expect(text).not.toContain(secret);
    const [row] = await chargesOf(reservationId);
    expect(row).toMatchObject({ tenant_key: tenantId, reference: `reservation:${reservationId}`, purpose: 'deposit', kind: 'pix', amount_cents: body.hold?.depositCents, status: 'pending', idempotency_key: `${reservationId}:deposit` });
    const sent = fakeStripe.lastBodyOf(INTENTS);
    expect(sent?.get('allowed_payment_method_types[0]')).toBe('pix');
    expect(Number(sent?.get('amount'))).toBe(body.hold?.depositCents ?? 0);
    expect(sent?.get('payment_method_data[billing_details][name]')).toBe(GUEST_NAME);
    expect(fakeStripe.requests.find((request) => request.path === INTENTS)?.idempotencyKey).toBe(`${reservationId}:deposit`);
    const job = await chargeJobOf(reservationId);
    expect(job).toMatchObject({ status: 'pending', ownerRef: tenantId, payload: { tenantId, reservationId } });
    expect(Object.keys(job.payload).sort()).toEqual(['reservationId', 'tenantId']);
    expect(job.runAt.getTime()).toBeGreaterThan(Date.now() + 60_000);
  });

  test('Pix with a discount: the charge is the net value, card is untouched, 0% turns it off', async () => {
    const setPercent = async (percent: number) => expect((await context.request({ method: 'PUT', path: '/v1/company/booking-rules', token: ownerToken, body: { isPrepaidBookingEnabled: true, pixDiscountPercent: percent, paymentPlan: 'deposit' } })).status).toBe(200);
    await setPercent(3);
    fakeStripe.clear();
    const pix = await holdOf(await siteHold({ method: 'pix' }));
    const total = pix.body.hold?.depositCents ?? 0;
    const discount = Math.round((total * 3) / 100);
    expect(discount).toBeGreaterThan(0);
    const [charge] = pix.body.payment?.charges ?? [];
    expect(charge).toMatchObject({ kind: 'pix', amountCents: total - discount, pixDiscountCents: discount });
    expect(Number(fakeStripe.lastBodyOf(INTENTS)?.get('amount'))).toBe(total - discount);
    const card = await holdOf(await siteHold({ method: 'card' }));
    expect(card.body.payment?.charges?.[0]?.amountCents).toBe(card.body.hold?.depositCents);
    await setPercent(0);
    const plain = await holdOf(await siteHold({ method: 'pix' }));
    expect(plain.body.payment?.charges?.[0]?.amountCents).toBe(plain.body.hold?.depositCents);
  });

  test('card: an intent paid in the Stripe form (secret only for the page); boleto waits for the payer address; deposit 100% charges the whole stay', async () => {
    fakeStripe.clear();
    const card = await holdOf(await siteHold({ method: 'card' }));
    const [cardRow] = await chargesOf(card.reservationId);
    expect(card.body.payment?.charges[0]).toMatchObject({ kind: 'embedded', purpose: 'deposit', amountCents: card.body.hold?.depositCents, paymentUrl: null, pix: null, embedded: { provider: 'stripe', publishableKey: FAKE_STRIPE_PUBLISHABLE_KEY, clientSecret: `${cardRow?.provider_charge_id}_secret_fake` } });
    expect(fakeStripe.lastBodyOf(INTENTS)?.get('confirm')).toBeNull();
    // The site form sends the CPF but no address: Stripe's boleto cannot be made yet, nothing is called.
    fakeStripe.clear();
    const boleto = await holdOf(await siteHold({ method: 'boleto' }));
    expect(boleto.body.status).toBe('awaiting_payment');
    expect(await chargesOf(boleto.reservationId)).toHaveLength(0);
    expect(fakeStripe.countOf('POST', INTENTS)).toBe(0);
    expect((await chargeJobOf(boleto.reservationId)).status).not.toBe('failed');
    expect((await context.request({ method: 'PUT', path: '/v1/company/booking-rules', token: ownerToken, body: { isPrepaidBookingEnabled: true, pixDiscountPercent: 0, paymentPlan: 'full', depositPercent: 50 } })).status).toBe(200);
    const full = await holdOf(await siteHold({ method: 'pix' }));
    expect(full.body.payment?.charges[0]).toMatchObject({ purpose: 'full', amountCents: full.body.hold?.totalCents });
    expect(full.body.hold?.depositCents).toBe(full.body.hold?.totalCents);
    expect((await chargesOf(full.reservationId))[0]).toMatchObject({ purpose: 'full', idempotency_key: `${full.reservationId}:full` });
    expect((await context.request({ method: 'PUT', path: '/v1/company/booking-rules', token: ownerToken, body: { isPrepaidBookingEnabled: true, pixDiscountPercent: 0, paymentPlan: 'deposit', depositPercent: 50 } })).status).toBe(200);
  });

  test('boleto is refused when the check-in is inside the configured minimum: no hold, no charge, no call', async () => {
    fakeStripe.clear();
    const checkIn = new Date(Date.now() + 3 * MILLISECONDS_PER_DAY).toISOString().slice(0, 10);
    const checkOut = new Date(Date.now() + 5 * MILLISECONDS_PER_DAY).toISOString().slice(0, 10);
    const response = await siteHold({ method: 'boleto', dates: { checkIn, checkOut } });
    expect(response.status).toBe(400);
    expect(fakeStripe.requests).toHaveLength(0);
  });

  test('a retry never creates a second charge: repeated and concurrent attempts and the durable job all find the same one', async () => {
    const { reservationId } = await holdOf(await siteHold({ method: 'pix' }));
    fakeStripe.clear();
    const { reservationCharges } = context.application.services;
    const outcomes = await Promise.all(Array.from({ length: 5 }, () => reservationCharges.ensureCharge({ tenantId, reservationId })));
    expect(outcomes.every((outcome) => outcome === 'existing')).toBe(true);
    const job = await runChargeJob(reservationId);
    expect(job.status).toBe('done');
    expect(await chargesOf(reservationId)).toHaveLength(1);
    expect(fakeStripe.countOf('POST', INTENTS)).toBe(0);
  });

  test('the hold is created even when the provider is down: the charge goes to the durable retry and the status says so; later it is made once', async () => {
    fakeStripe.setMode('down');
    const { body, reservationId } = await holdOf(await siteHold({ method: 'pix' }));
    expect(body).toMatchObject({ status: 'awaiting_payment', payment: { state: 'charge_pending', charges: [] } });
    expect(await chargesOf(reservationId)).toHaveLength(0);
    expect((await rowOf(reservationId))?.status).toBe('awaiting_payment');

    const retried = await runChargeJob(reservationId);
    expect(retried).toMatchObject({ status: 'pending', attempts: 1 });
    expect(retried.lastError).toBeTruthy();
    expect(retried.nextRunAt.getTime()).toBeGreaterThan(Date.now());
    const staff = dataOf<StaffPaymentView>((await context.request({ method: 'GET', path: `/v1/reservations/${reservationId}/payment`, token: ownerToken })).body);
    expect(staff).toMatchObject({ state: 'charge_pending', charges: [], creation: { attempts: 1, maxAttempts: 5 }, stripe: { references: [] } });

    fakeStripe.setMode('ok');
    fakeStripe.clear();
    expect((await runChargeJob(reservationId)).status).toBe('done');
    expect(await chargesOf(reservationId)).toHaveLength(1);
    expect(fakeStripe.countOf('POST', INTENTS)).toBe(1);
    const after = dataOf<StaffPaymentView>((await context.request({ method: 'GET', path: `/v1/reservations/${reservationId}/payment`, token: ownerToken })).body);
    expect(after).toMatchObject({ state: 'ready', creation: null });
  });

  test('a refusal that will not improve ends the job failed for the team to see; the hold stays', async () => {
    fakeStripe.setMode('rejects');
    const { body, reservationId } = await holdOf(await siteHold({ method: 'pix' }));
    expect(body.payment?.state).toBe('charge_pending');
    const failed = await runChargeJob(reservationId);
    expect(failed).toMatchObject({ status: 'failed', attempts: 1 });
    expect(failed.lastError).toContain('charge refused');
    expect(failed.lastError).not.toContain(GUEST_NAME);
    const staff = dataOf<StaffPaymentView>((await context.request({ method: 'GET', path: `/v1/reservations/${reservationId}/payment`, token: ownerToken })).body);
    expect(staff).toMatchObject({ state: 'charge_failed', charges: [], creation: null, failureReason: 'PAYMENT_CONFIG_INVALID' });
    expect(JSON.stringify(staff)).not.toContain('invalid payer data');
    expect((await rowOf(reservationId))?.status).toBe('awaiting_payment');
    fakeStripe.setMode('ok');
  });

  test('a boleto placed without the payer data (panel, robot) waits for the guest instead of inventing a document', async () => {
    fakeStripe.clear();
    const placed = await panelHold('boleto');
    expect(placed.isHold).toBe(true);
    expect(fakeStripe.countOf('POST', INTENTS)).toBe(0);
    const job = await runChargeJob(placed.reservation.id);
    expect(job.status).toBe('done');
    expect(await chargesOf(placed.reservation.id)).toHaveLength(0);
    expect(fakeStripe.countOf('POST', INTENTS)).toBe(0);
  });

  test('the process dies after the hold commits and before the provider call: the worker makes exactly one charge later, even with two workers at once', async () => {
    const services = context.application.services;
    // A hold whose inline attempt never happens (the process died): only the durable job remains.
    const dying = new PlaceHoldService({
      database, reservationsService: services.reservationsService, quotes: services.quotes, tenantsService: services.tenantsService, scheduler: context.application.reservationJobs.scheduler,
      charges: { scheduleSecurityDepositCreation: async () => undefined, trySecurityDepositNow: async () => undefined, isEnabled: (id) => services.reservationCharges.isEnabled(id), scheduleCreation: (params) => services.reservationCharges.scheduleCreation(params), guestViewOfHold: (params) => services.reservationCharges.guestViewOfHold(params), tryCreateNow: async () => undefined },
    });
    counter += 1;
    const placed = await dying.holdOrRequest({
      tenantId, channel: 'panel', ip: '127.0.0.1', paymentMethod: 'pix',
      input: { kind: 'lodging', packageId, guestName: GUEST_NAME, guestPhone: `00979${String(counter).padStart(6, '0')}`, guestEmail: null, ...nextDates(), guests: 2, adults: 2, children: 0, childrenAges: [], notes: '' },
    });
    const reservationId = placed.reservation.id;
    expect(await chargesOf(reservationId)).toHaveLength(0);
    expect(placed.payment?.state).toBe('charge_pending');
    fakeStripe.clear();
    const job = await chargeJobOf(reservationId);
    await context.application.reservationJobs.queue.reschedule({ idempotencyKey: job.idempotencyKey, runAt: new Date() });
    await Promise.all([context.application.reservationJobs.worker.runOnce(), context.application.reservationJobs.worker.runOnce()]);
    expect(await chargesOf(reservationId)).toHaveLength(1);
    expect(fakeStripe.countOf('POST', INTENTS)).toBe(1);
    expect((await chargeJobOf(reservationId)).status).toBe('done');
  });

  test('a slow provider does not hold the guest: past the deadline the response says charge_pending; the abandoned attempt ends harmlessly and the job finds one charge', async () => {
    const services = context.application.services;
    const impatient = new PlaceHoldService({
      database, reservationsService: services.reservationsService, quotes: services.quotes, tenantsService: services.tenantsService, scheduler: context.application.reservationJobs.scheduler,
      charges: {
        scheduleSecurityDepositCreation: async () => undefined, trySecurityDepositNow: async () => undefined, isEnabled: (id) => services.reservationCharges.isEnabled(id), scheduleCreation: (params) => services.reservationCharges.scheduleCreation(params), guestViewOfHold: (params) => services.reservationCharges.guestViewOfHold(params),
        tryCreateNow: (params) => services.reservationCharges.tryCreateNow({ ...params, deadlineMs: 300 }),
      },
    });
    counter += 1;
    fakeStripe.clear();
    fakeStripe.setWriteDelay(1500);
    const startedAt = Date.now();
    const placed = await impatient.holdOrRequest({
      tenantId, channel: 'panel', ip: '127.0.0.1', paymentMethod: 'pix',
      input: { kind: 'lodging', packageId, guestName: GUEST_NAME, guestPhone: `00980${String(counter).padStart(6, '0')}`, guestEmail: null, ...nextDates(), guests: 2, adults: 2, children: 0, childrenAges: [], notes: '' },
    });
    fakeStripe.setWriteDelay(0);
    expect(Date.now() - startedAt).toBeLessThan(1400);
    expect(placed.payment).toMatchObject({ state: 'charge_pending', charges: [] });
    const reservationId = placed.reservation.id;
    await new Promise((resolve) => setTimeout(resolve, 2500));
    expect(await chargesOf(reservationId)).toHaveLength(1);
    const job = await runChargeJob(reservationId);
    expect(job.status).toBe('done');
    expect(await chargesOf(reservationId)).toHaveLength(1);
    expect(fakeStripe.countOf('POST', INTENTS)).toBe(1);
  });

  test('the answer was lost: a second attempt sends the same idempotency key and Stripe answers with the same intent', async () => {
    const { reservationId } = await holdOf(await siteHold({ method: 'pix' }));
    const [stored] = await chargesOf(reservationId);
    await database.execute(sql`DELETE FROM payment.charges WHERE reference = ${`reservation:${reservationId}`}`);
    fakeStripe.clear();
    expect(await context.application.services.reservationCharges.ensureCharge({ tenantId, reservationId })).toBe('created');
    const [again] = await chargesOf(reservationId);
    expect(again?.provider_charge_id).toBe(stored?.provider_charge_id ?? '');
    expect(fakeStripe.requests.find((request) => request.path === INTENTS)?.idempotencyKey).toBe(`${reservationId}:deposit`);
    expect(fakeStripe.intentsOf(`reservation:${reservationId}`)).toHaveLength(1);
  });

  test('a provider message that echoes the guest CPF and e-mail reaches neither a log line nor the job nor the team view', async () => {
    const cpf = buildValidCpf(900);
    const mail = 'hospede.exposto@example.invalid';
    const lines: string[] = [];
    setLogSink((line) => lines.push(line));
    fakeStripe.setRejectMessage(`CPF ${cpf} invalido para ${mail}`);
    fakeStripe.setMode('rejects');
    const { reservationId } = await holdOf(await siteHold({ method: 'pix' }));
    const failed = await runChargeJob(reservationId);
    fakeStripe.setMode('ok');
    fakeStripe.setRejectMessage('invalid payer data');
    setLogSink(undefined);
    const staff = await context.request({ method: 'GET', path: `/v1/reservations/${reservationId}/payment`, token: ownerToken });
    for (const echoed of [cpf, cpf.replace(/\D/g, ''), mail]) {
      expect(lines.join('\n')).not.toContain(echoed);
      expect(failed.lastError ?? '').not.toContain(echoed);
      expect(JSON.stringify(staff.body)).not.toContain(echoed);
    }
    expect(lines.join('\n')).toContain('charge left to the retry job');
  });

  test('a declined card keeps the reservation: the hold, its deadline and its timer stay; the failed charge is no longer offered', async () => {
    const { reservationId } = await holdOf(await siteHold({ method: 'card' }));
    expect((await runChargeJob(reservationId)).status).toBe('done');
    await database.execute(sql`UPDATE payment.charges SET status = 'failed', status_reason = 'declined' WHERE reference = ${`reservation:${reservationId}`}`);
    const row = await rowOf(reservationId);
    expect(row?.status).toBe('awaiting_payment');
    expect((await jobsOf(reservationId)).find((job) => job.kind === 'expire_hold')?.status).toBe('pending');
    const staff = dataOf<StaffPaymentView>((await context.request({ method: 'GET', path: `/v1/reservations/${reservationId}/payment`, token: ownerToken })).body);
    expect(staff.charges).toHaveLength(1);
    expect(staff.charges[0]).toMatchObject({ status: 'failed', kind: 'embedded' });
    expect(staff.state).toBe('none');
  });

  test('the timer does nothing once the hold is closed: no call to the provider, no charge', async () => {
    fakeStripe.setMode('down');
    const { reservationId } = await holdOf(await siteHold({ method: 'pix' }));
    fakeStripe.setMode('ok');
    fakeStripe.clear();
    await database.update(reservations).set({ status: 'expired' }).where(eq(reservations.id, reservationId));
    expect((await runChargeJob(reservationId)).status).toBe('done');
    expect(fakeStripe.requests).toHaveLength(0);
    expect(await chargesOf(reservationId)).toHaveLength(0);
  });

  test('the company stops charging after the hold: the job ends failed with a stable reason instead of a silent done, unless a charge already exists', async () => {
    fakeStripe.setMode('down');
    const { reservationId } = await holdOf(await siteHold({ method: 'pix' }));
    fakeStripe.setMode('ok');
    await setConnection({ lastTestStatus: 'rejected' });
    fakeStripe.clear();
    const failed = await runChargeJob(reservationId);
    expect(failed).toMatchObject({ status: 'failed' });
    expect(failed.lastError).toContain('charge unavailable: PAYMENT_CONNECTION_UNAVAILABLE');
    expect(fakeStripe.requests).toHaveLength(0);
    const staff = dataOf<StaffPaymentView>((await context.request({ method: 'GET', path: `/v1/reservations/${reservationId}/payment`, token: ownerToken })).body);
    expect(staff).toMatchObject({ state: 'charge_failed', failureReason: 'PAYMENT_CONNECTION_UNAVAILABLE' });
    await setConnection({ lastTestStatus: 'valid' });
    const withCharge = await holdOf(await siteHold({ method: 'pix' }));
    await setConnection({ lastTestStatus: 'rejected' });
    expect((await runChargeJob(withCharge.reservationId)).status).toBe('done');
    await setConnection({ lastTestStatus: 'valid' });
  });

  test('converting a pending request into a hold charges it too', async () => {
    expect((await context.request({ method: 'PUT', path: '/v1/company/booking-rules', token: ownerToken, body: { isPrepaidBookingEnabled: false } })).status).toBe(200);
    const pending = await holdOf(await siteHold());
    expect(pending.body.status).toBe('pending');
    expect((await context.request({ method: 'PUT', path: '/v1/company/booking-rules', token: ownerToken, body: { isPrepaidBookingEnabled: true, pixDiscountPercent: 0, paymentPlan: 'deposit' } })).status).toBe(200);
    const converted = await context.request({ method: 'POST', path: `/v1/reservations/${pending.reservationId}/hold`, token: ownerToken, body: { paymentMethod: 'pix' } });
    expect(converted.status).toBe(200);
    const staff = dataOf<StaffPaymentView>((await context.request({ method: 'GET', path: `/v1/reservations/${pending.reservationId}/payment`, token: ownerToken })).body);
    expect(staff.state).toBe('ready');
    expect(staff.charges[0]).toMatchObject({ purpose: 'deposit', kind: 'pix', amountCents: (await rowOf(pending.reservationId))?.depositCents });
  });

  test('the guest pays their own pending request: it becomes a hold with a charge; a stranger or a started stay is refused', async () => {
    await connectStripe();
    const owner = { phone: '(00) 97777-3101', cpf: buildValidCpf(7301), ip: 'pay-pending-a', name: 'Hospede Que Paga' };
    const stranger = { phone: '(00) 97777-3102', cpf: buildValidCpf(7302), ip: 'pay-pending-b', name: 'Hospede De Fora' };
    const ownerCookie = await signUpGuest({ context, slug: SLUG, ...owner });
    const strangerCookie = await signUpGuest({ context, slug: SLUG, ...stranger });
    expect((await context.request({ method: 'PUT', path: '/v1/company/booking-rules', token: ownerToken, body: { isPrepaidBookingEnabled: false } })).status).toBe(200);
    const pending = await holdOf(await siteHold({ cookie: ownerCookie }));
    expect(pending.body.status).toBe('pending');
    expect((await context.request({ method: 'PUT', path: '/v1/company/booking-rules', token: ownerToken, body: { isPrepaidBookingEnabled: true, pixDiscountPercent: 0, paymentPlan: 'deposit' } })).status).toBe(200);
    const path = `/v1/public/${SLUG}/guests/me/reservations/${pending.body.code}/payment/start`;
    expect((await context.request({ method: 'POST', path, ip: 'pay-pending-1', headers: { cookie: strangerCookie }, body: { paymentMethod: 'pix' } })).status).toBe(404);
    const started = await context.request({ method: 'POST', path, ip: 'pay-pending-1', headers: { cookie: ownerCookie }, body: { paymentMethod: 'pix' } });
    expect(started.status).toBe(200);
    expect(dataOf<{ status: string }>(started.body).status).toBe('awaiting_payment');
    const staff = dataOf<StaffPaymentView>((await context.request({ method: 'GET', path: `/v1/reservations/${pending.reservationId}/payment`, token: ownerToken })).body);
    expect(staff.state).toBe('ready');
    // A second tap finds no pending request any more.
    expect((await context.request({ method: 'POST', path, ip: 'pay-pending-1', headers: { cookie: ownerCookie }, body: { paymentMethod: 'pix' } })).status).toBe(400);
    // A request whose entry date already came cannot be paid: it would hold dates in the past.
    expect((await context.request({ method: 'PUT', path: '/v1/company/booking-rules', token: ownerToken, body: { isPrepaidBookingEnabled: false } })).status).toBe(200);
    const old = await holdOf(await siteHold({ cookie: ownerCookie }));
    await database.update(reservations).set({ checkIn: '2020-01-01', checkOut: '2020-01-03' }).where(eq(reservations.id, old.reservationId));
    expect((await context.request({ method: 'PUT', path: '/v1/company/booking-rules', token: ownerToken, body: { isPrepaidBookingEnabled: true, pixDiscountPercent: 0, paymentPlan: 'deposit' } })).status).toBe(200);
    const late = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests/me/reservations/${old.body.code}/payment/start`, ip: 'pay-pending-1', headers: { cookie: ownerCookie }, body: {} });
    expect(late.status).toBe(400);
  });

  test('ids only: nothing of the guest reaches a log line or a job', async () => {
    const lines: string[] = [];
    setLogSink((line) => lines.push(line));
    fakeStripe.setMode('down');
    const { reservationId, body } = await holdOf(await siteHold({ method: 'pix' }));
    await runChargeJob(reservationId);
    fakeStripe.setMode('ok');
    await runChargeJob(reservationId);
    setLogSink(undefined);
    const logged = lines.join('\n');
    expect(logged).toContain('reservation-charge');
    for (const personal of [GUEST_NAME, 'example.invalid', '00977', FAKE_STRIPE_PIX_DATA, FAKE_STRIPE_SECRET_KEY, 'cpfCnpj', body.code]) expect(logged).not.toContain(personal);
    for (const job of await jobsOf(reservationId)) expect(JSON.stringify(job.payload)).not.toContain('Hóspede');
  });
});

describe('who may read a charge (BOLA)', () => {
  test('staff: only the reservation of the token company; another company gets 404 and the provider is never asked', async () => {
    const { reservationId } = await holdOf(await siteHold({ method: 'pix' }));
    const otherToken = await tokenOfNewOwner('outra-cobranca');
    fakeStripe.clear();
    expect((await context.request({ method: 'GET', path: `/v1/reservations/${reservationId}/payment`, token: otherToken })).status).toBe(404);
    expect((await context.request({ method: 'GET', path: `/v1/reservations/${reservationId}/payment` })).status).toBe(401);
    const own = await context.request({ method: 'GET', path: `/v1/reservations/${reservationId}/payment`, token: ownerToken });
    expect(own.status).toBe(200);
    expect(JSON.stringify(own.body)).not.toContain('providerChargeId');
    expect(fakeStripe.requests).toHaveLength(0);
  });

  test('guest: only the signed-in guest of that reservation; another guest, no session and another company all fail', async () => {
    const owner = { phone: '(00) 97777-1001', cpf: buildValidCpf(7001), ip: 'charge-guest-a', name: 'Hospede Dona Da Reserva' };
    const stranger = { phone: '(00) 97777-1002', cpf: buildValidCpf(7002), ip: 'charge-guest-b', name: 'Hospede Estranho' };
    const ownerCookie = await signUpGuest({ context, slug: SLUG, ...owner });
    const strangerCookie = await signUpGuest({ context, slug: SLUG, ...stranger });
    const { body } = await holdOf(await siteHold({ method: 'pix', cookie: ownerCookie }));
    const path = (slug: string) => `/v1/public/${slug}/guests/me/reservations/${body.code}/payment`;
    const read = (cookie: string | undefined, slug = SLUG) => context.request({ method: 'GET', path: path(slug), ip: `charge-read-${counter}`, ...(cookie ? { headers: { cookie } } : {}) });
    const mine = await read(ownerCookie);
    expect(mine.status).toBe(200);
    const view = dataOf<GuestPaymentView>(mine.body);
    expect(view.state).toBe('ready');
    expect(view.charges[0]).toMatchObject({ kind: 'pix', pix: { copyPaste: FAKE_STRIPE_PIX_DATA } });
    expect((await read(strangerCookie)).status).toBe(404);
    expect((await read(undefined)).status).toBe(401);
    const other = await new TenantsService(database).create(buildExtraTenantParams('outra-cobranca-hospede'));
    expect((await read(ownerCookie, other.slug)).status).toBe(401);
  });
});

describe('the team reads and cancels the company charges (T3.8)', () => {
  type ChargeItem = { id: string; reference: string; status: string; kind: string; amountCents: number };
  type ChargePage = { data: ChargeItem[]; pagination: { total: number; page: number; pageSize: number; totalPages: number } };

  test('one reservation: its charges by page; the detail carries the refunds; another company never sees them', async () => {
    const { reservationId } = await holdOf(await siteHold({ method: 'pix' }));
    const reference = `reservation:${reservationId}`;
    const listed = await context.request({ method: 'GET', path: `/v1/payments/charges?reference=${encodeURIComponent(reference)}&statuses=pending,approved&pageSize=10`, token: ownerToken });
    expect(listed.status).toBe(200);
    const page = listed.body as ChargePage;
    expect(page.pagination).toEqual({ total: 1, page: 1, pageSize: 10, totalPages: 1 });
    expect(page.data[0]).toMatchObject({ reference, status: 'pending', kind: 'pix' });
    const chargeId = page.data[0]?.id ?? '';
    const detail = await context.request({ method: 'GET', path: `/v1/payments/charges/${chargeId}`, token: ownerToken });
    expect(dataOf<{ refunds: unknown[] }>(detail.body).refunds).toEqual([]);
    const otherToken = await tokenOfNewOwner('outra-lista-cobranca');
    expect((await context.request({ method: 'GET', path: `/v1/payments/charges/${chargeId}`, token: otherToken })).status).toBe(404);
    expect((await context.request({ method: 'GET', path: `/v1/payments/charges?reference=${encodeURIComponent(reference)}`, token: otherToken })).body).toMatchObject({ data: [], pagination: { total: 0 } });
    expect((await context.request({ method: 'POST', path: `/v1/payments/charges/${chargeId}/cancel`, token: otherToken })).status).toBe(404);
  });

  test('cancelling an open charge: cancelled at the provider, written in the reservation history; a second cancel is a 409', async () => {
    const { reservationId } = await holdOf(await siteHold({ method: 'pix' }));
    const [charge] = (await chargesOf(reservationId)) as unknown as { id: string }[];
    const chargeId = charge?.id ?? '';
    const cancelled = await context.request({ method: 'POST', path: `/v1/payments/charges/${chargeId}/cancel`, token: ownerToken });
    expect(cancelled.status).toBe(200);
    expect(dataOf<{ status: string; statusReason: string }>(cancelled.body)).toMatchObject({ status: 'failed', statusReason: 'cancelled' });
    const history = await database.execute<{ action: string; metadata: { origin: string; changes: unknown } }>(sql`SELECT action, metadata FROM audit_events WHERE target_id = ${reservationId} AND action = 'reservation.charge_cancelled'`);
    expect(history[0]?.metadata).toMatchObject({ origin: 'panel', changes: [{ field: 'payment', from: 'pending', to: 'cancelled' }] });
    const again = await context.request({ method: 'POST', path: `/v1/payments/charges/${chargeId}/cancel`, token: ownerToken });
    expect(again.status).toBe(409);
    expect((again.body as { error: { code: string } }).error.code).toBe('CHARGE_NOT_CANCELLABLE');
  });
});

describe('boleto through Stripe: CPF and address typed in "Minha conta", never stored', () => {
  test('the guest types the payer data and gets the line and the PDF; another guest gets 404', async () => {
    await connectStripe();
    const owner = { phone: '(00) 97777-3001', cpf: buildValidCpf(7201), ip: 'boleto-a', name: 'Hospede Do Boleto' };
    const stranger = { phone: '(00) 97777-3002', cpf: buildValidCpf(7202), ip: 'boleto-b', name: 'Hospede Sem Boleto' };
    const ownerCookie = await signUpGuest({ context, slug: SLUG, ...owner });
    const strangerCookie = await signUpGuest({ context, slug: SLUG, ...stranger });
    const { body, reservationId } = await holdOf(await siteHold({ method: 'boleto', cookie: ownerCookie }));
    const path = `/v1/public/${SLUG}/guests/me/reservations/${body.code}/payment/boleto`;
    const cpf = buildValidCpf(7203);
    const payer = { cpf, address: { postalCode: '01001-000', street: 'Rua Fictícia', number: '10', city: 'Cidade Exemplo', state: 'sp' } };
    expect((await context.request({ method: 'POST', path, ip: 'boleto-1', headers: { cookie: strangerCookie }, body: payer })).status).toBe(404);
    expect((await context.request({ method: 'POST', path, ip: 'boleto-1', headers: { cookie: ownerCookie }, body: { ...payer, address: { ...payer.address, postalCode: '123' } } })).status).toBe(400);
    fakeStripe.clear();
    const issued = await context.request({ method: 'POST', path, ip: 'boleto-1', headers: { cookie: ownerCookie }, body: payer });
    expect(issued.status).toBe(200);
    expect(dataOf<GuestPaymentView>(issued.body).charges[0]).toMatchObject({ kind: 'boleto', amountCents: body.hold?.depositCents, boleto: { identificationField: FAKE_STRIPE_BOLETO_NUMBER, url: expect.stringContaining('.pdf') } });
    const sent = fakeStripe.lastBodyOf(INTENTS);
    expect(sent?.get('allowed_payment_method_types[0]')).toBe('boleto');
    expect(sent?.get('payment_method_data[boleto][tax_id]')).toBe(cpf.replace(/\D/g, ''));
    expect(sent?.get('payment_method_data[billing_details][address][postal_code]')).toBe('01001000');
    expect(sent?.get('payment_method_data[billing_details][address][state]')).toBe('SP');
    // Nothing of the payer stays with us.
    const stored = await database.execute<{ found: number }>(sql`SELECT count(*)::int AS found FROM payment.charges WHERE row_to_json(charges)::text LIKE ${`%${cpf.replace(/\D/g, '')}%`} OR row_to_json(charges)::text LIKE '%Fictícia%'`);
    expect(stored[0]?.found).toBe(0);
    for (const job of await jobsOf(reservationId)) expect(JSON.stringify(job.payload)).not.toContain('Fictícia');

    // The boleto is announced on WhatsApp once (a repeat of the same boleto queues nothing new), as ids only.
    const noticeJobs = () => database.execute<{ template_name: string }>(sql`SELECT * FROM whatsapp_outbound_jobs WHERE reservation_id = ${reservationId} AND idempotency_key LIKE 'wa:boleto-issued:%'`);
    expect((await noticeJobs()).map((job) => job.template_name)).toEqual([BOLETO_ISSUED_NOTICE]);
    await context.request({ method: 'POST', path, ip: 'boleto-1', headers: { cookie: ownerCookie }, body: payer });
    expect(await noticeJobs()).toHaveLength(1);
    expect(JSON.stringify((await noticeJobs())[0])).not.toContain(cpf.replace(/\D/g, ''));

    // The sender: inside the 24 h window and to a phone the owner's account proved it sends the PDF link, then the typeable line alone; otherwise nothing.
    const [owned] = await database.select({ tenantId: reservations.tenantId }).from(reservations).where(eq(reservations.id, reservationId));
    const texts: string[] = [];
    let isWindowOpen = true;
    const sender = createBoletoIssuedSender({
      database, isDeliveryEnabled: true, timeZoneOf: async () => 'America/Sao_Paulo',
      conversationsService: { windowStateForPhone: async () => ({ isWindowOpen }) as never, sendSystemText: async ({ body }: { body: string }) => { texts.push(body); return undefined as never; } },
      botTexts: { renderBotText: async ({ key, variables }: { key: string; variables?: Record<string, string> }) => `${key} ${variables?.boletoUrl ?? ''}` } as never,
      openBoletoOf: async () => ({ url: 'https://example.invalid/boleto/x.pdf', identificationField: FAKE_STRIPE_BOLETO_NUMBER, dueAt: new Date().toISOString() }),
    });
    const run = () => sender({ tenantId: owned?.tenantId ?? '', reservationId } as never);
    await run();
    expect(texts).toEqual([]); // the phone is not proven yet
    expect(texts).toEqual([]);
    // Demo numbers (DDD 00) never get messages, so the test moves the owner to a real-looking one and proves it.
    await database.execute(sql`UPDATE guest_accounts SET phone = '+5541998761234', phone_verified_at = now() WHERE id = (SELECT guest_account_id FROM reservations WHERE id = ${reservationId})`);
    await database.execute(sql`UPDATE reservations SET guest_phone = '+55 41 99876-1234' WHERE id = ${reservationId}`);
    isWindowOpen = false;
    await run();
    expect(texts).toEqual([]); // window closed: nothing automatic
    isWindowOpen = true;
    await run();
    expect(texts).toEqual(['payment_boleto_issued https://example.invalid/boleto/x.pdf', FAKE_STRIPE_BOLETO_NUMBER]);
    await database.update(reservations).set({ status: 'cancelled' }).where(eq(reservations.id, reservationId));
    texts.length = 0;
    await run();
    expect(texts).toEqual([]); // no longer awaiting payment
  });
});

describe('card in the Stripe form: saved only for the signed-in owner, paid again without the number', () => {
  type SavedCard = { id: string; last4: string; brand: string; isDefault: boolean };
  const statusTokenOf = (response: { body: unknown }) => dataOf<{ statusToken: string }>(response.body as Record<string, unknown>).statusToken;
  const cardsOf = (cookie: string | undefined) => context.request({ method: 'GET', path: `/v1/public/${SLUG}/guests/me/cards`, ip: 'card-save-list', ...(cookie ? { headers: { cookie } } : {}) });
  const intentIdOf = async (reservationId: string) => (await chargesOf(reservationId)).find((charge) => charge.kind === 'embedded')?.provider_charge_id ?? '';

  test('without a session nothing is saved; the owner saves it, pays the next one with it (3DS and refusal included) and removes it', async () => {
    await connectStripe();
    const owner = { phone: '(00) 97777-2001', cpf: buildValidCpf(7101), ip: 'card-save-a', name: 'Hospede Do Cartao' };
    const stranger = { phone: '(00) 97777-2002', cpf: buildValidCpf(7102), ip: 'card-save-b', name: 'Hospede Sem Cartao' };
    const ownerCookie = await signUpGuest({ context, slug: SLUG, ...owner });
    const strangerCookie = await signUpGuest({ context, slug: SLUG, ...stranger });

    // No session: asking to save the card is a 404 that says nothing; the payment itself is Stripe's form.
    const anonymous = await siteHold({ method: 'card' });
    const anonymousHold = await holdOf(anonymous);
    expect((await context.request({ method: 'POST', path: `/v1/public/${SLUG}/reservation-requests/${anonymousHold.body.code}/payment/card/save`, ip: 'card-save-0', body: { token: statusTokenOf(anonymous) } })).status).toBe(404);

    // Signed in, right after the hold: the intent gets a customer and is set to keep the card.
    const first = await siteHold({ method: 'card', cookie: ownerCookie });
    const firstHold = await holdOf(first);
    const base = `/v1/public/${SLUG}/reservation-requests/${firstHold.body.code}/payment`;
    expect((await context.request({ method: 'POST', path: `${base}/card/save`, ip: 'card-save-1', headers: { cookie: ownerCookie }, body: { token: 'x' } })).status).toBe(404);
    expect((await context.request({ method: 'POST', path: `${base}/card/save`, ip: 'card-save-1', headers: { cookie: ownerCookie }, body: { token: statusTokenOf(first) } })).status).toBe(200);
    const firstIntent = fakeStripe.intent(await intentIdOf(firstHold.reservationId));
    expect(firstIntent?.customer).toMatch(/^cus_fake_/);
    expect(firstIntent?.setup_future_usage).toBe('on_session');
    // Before the payment there is no card to remember.
    expect(dataOf<{ savedCard: unknown }>((await context.request({ method: 'POST', path: `${base}/card/remember`, ip: 'card-save-1', headers: { cookie: ownerCookie }, body: { token: statusTokenOf(first) } })).body).savedCard).toBeNull();
    fakeStripe.pay(firstIntent?.id ?? '');
    const remembered = await context.request({ method: 'POST', path: `${base}/card/remember`, ip: 'card-save-1', headers: { cookie: ownerCookie }, body: { token: statusTokenOf(first) } });
    expect(remembered.status).toBe(200);
    const savedCard = dataOf<{ savedCard: SavedCard }>(remembered.body).savedCard;
    expect(savedCard).toMatchObject({ last4: '4242', brand: 'visa', isDefault: true });
    const listed = await cardsOf(ownerCookie);
    expect(JSON.stringify(listed.body)).not.toContain('pm_fake');
    expect(dataOf<SavedCard[]>(listed.body).map((card) => card.id)).toEqual([savedCard.id]);
    expect(dataOf<unknown[]>((await cardsOf(strangerCookie)).body)).toHaveLength(0);
    expect((await cardsOf(undefined)).status).toBe(401);
    const rows = await database.execute<{ token: string }>(sql`SELECT token FROM payment.saved_cards`);
    expect(rows.every((row) => !row.token.includes('pm_fake'))).toBe(true);

    // Next purchase from "Minha conta": the saved card confirms the intent at Stripe.
    const second = await holdOf(await siteHold({ method: 'card', cookie: ownerCookie }));
    const savedPath = (code: string) => `/v1/public/${SLUG}/guests/me/reservations/${code}/payment/saved-card`;
    expect((await context.request({ method: 'POST', path: savedPath(second.body.code), ip: 'card-save-2', headers: { cookie: strangerCookie }, body: { savedCardId: savedCard.id } })).status).toBe(404);
    fakeStripe.clear();
    const paid = await context.request({ method: 'POST', path: savedPath(second.body.code), ip: 'card-save-2', headers: { cookie: ownerCookie }, body: { savedCardId: savedCard.id } });
    expect(paid.status).toBe(200);
    expect(dataOf<{ outcome: string }>(paid.body).outcome).toBe('approved');
    const secondIntentId = await intentIdOf(second.reservationId);
    expect(fakeStripe.lastBodyOf(`${INTENTS}/${secondIntentId}/confirm`)?.get('payment_method')).toBe(`pm_fake_saved_${firstIntent?.id}`);
    const audit = await database.execute<{ metadata: unknown }>(sql`SELECT metadata FROM audit_events WHERE target_id = ${second.reservationId} AND action = 'reservation.card_payment_on_site'`);
    expect(audit.map((row) => row.metadata)).toEqual([{ outcome: 'approved', savedCard: true }]);

    // A card the bank sends to 3DS: the page gets the client secret to finish it; a declined one says so.
    const third = await siteHold({ method: 'card', cookie: ownerCookie });
    const thirdHold = await holdOf(third);
    const thirdBase = `/v1/public/${SLUG}/reservation-requests/${thirdHold.body.code}/payment`;
    expect((await context.request({ method: 'POST', path: `${thirdBase}/card/save`, ip: 'card-save-3', headers: { cookie: ownerCookie }, body: { token: statusTokenOf(third) } })).status).toBe(200);
    fakeStripe.pay(await intentIdOf(thirdHold.reservationId), undefined, FAKE_STRIPE_3DS_METHOD);
    const strongCard = dataOf<{ savedCard: SavedCard }>((await context.request({ method: 'POST', path: `${thirdBase}/card/remember`, ip: 'card-save-3', headers: { cookie: ownerCookie }, body: { token: statusTokenOf(third) } })).body).savedCard;
    expect(strongCard).toMatchObject({ last4: '3184', isDefault: true });
    const fourth = await holdOf(await siteHold({ method: 'card', cookie: ownerCookie }));
    const action = await context.request({ method: 'POST', path: savedPath(fourth.body.code), ip: 'card-save-4', headers: { cookie: ownerCookie }, body: { savedCardId: strongCard.id } });
    expect(action.status).toBe(200);
    expect(dataOf<{ outcome: string; clientSecret: string }>(action.body)).toEqual({ outcome: 'action', clientSecret: `${await intentIdOf(fourth.reservationId)}_secret_fake` });

    // Removing: a stranger cannot; the owner can, the method is detached at Stripe, and it no longer pays.
    expect((await context.request({ method: 'DELETE', path: `/v1/public/${SLUG}/guests/me/cards/${savedCard.id}`, ip: 'card-save-5', headers: { cookie: strangerCookie } })).status).toBe(404);
    fakeStripe.clear();
    expect((await context.request({ method: 'DELETE', path: `/v1/public/${SLUG}/guests/me/cards/${savedCard.id}`, ip: 'card-save-5', headers: { cookie: ownerCookie } })).status).toBe(204);
    expect(fakeStripe.detached).toEqual([`pm_fake_saved_${firstIntent?.id}`]);
    expect(dataOf<SavedCard[]>((await cardsOf(ownerCookie)).body).map((card) => card.id)).toEqual([strongCard.id]);
    const fifth = await holdOf(await siteHold({ method: 'card', cookie: ownerCookie }));
    expect((await context.request({ method: 'POST', path: savedPath(fifth.body.code), ip: 'card-save-6', headers: { cookie: ownerCookie }, body: { savedCardId: savedCard.id } })).status).toBe(404);

    // Asking to erase the account takes every saved card at once.
    expect((await context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests/me/data-deletion-request`, ip: 'card-save-7', headers: { cookie: ownerCookie } })).status).toBe(201);
    expect(dataOf<unknown[]>((await cardsOf(ownerCookie)).body)).toHaveLength(0);
    const erased = await database.execute<{ count: number }>(sql`SELECT count(*)::int AS count FROM payment.saved_cards WHERE token IS NOT NULL`);
    expect(erased[0]?.count).toBe(0);
  });

  test('a declined saved card answers 402 without digits and leaves the charge open; a Pix reservation has no card to pay', async () => {
    await connectStripe();
    const guest = { phone: '(00) 97777-2101', cpf: buildValidCpf(7111), ip: 'card-refused-a', name: 'Hospede Recusado' };
    const cookie = await signUpGuest({ context, slug: SLUG, ...guest });
    const first = await siteHold({ method: 'card', cookie });
    const firstHold = await holdOf(first);
    const base = `/v1/public/${SLUG}/reservation-requests/${firstHold.body.code}/payment`;
    await context.request({ method: 'POST', path: `${base}/card/save`, ip: 'card-refused-1', headers: { cookie }, body: { token: statusTokenOf(first) } });
    fakeStripe.pay(await intentIdOf(firstHold.reservationId), undefined, FAKE_STRIPE_REFUSED_METHOD);
    const card = dataOf<{ savedCard: SavedCard }>((await context.request({ method: 'POST', path: `${base}/card/remember`, ip: 'card-refused-1', headers: { cookie }, body: { token: statusTokenOf(first) } })).body).savedCard;
    const second = await holdOf(await siteHold({ method: 'card', cookie }));
    const refused = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests/me/reservations/${second.body.code}/payment/saved-card`, ip: 'card-refused-2', headers: { cookie }, body: { savedCardId: card.id } });
    expect(refused.status).toBe(402);
    const refusal = (refused.body as { error: { code: string; message: string } }).error;
    expect(refusal.code).toBe('CARD_PAYMENT_REFUSED');
    expect(refusal.message).not.toMatch(/\d{4}/);
    expect((await chargesOf(second.reservationId))[0]?.status).toBe('pending');
    const pix = await holdOf(await siteHold({ method: 'pix', cookie }));
    expect((await context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests/me/reservations/${pix.body.code}/payment/saved-card`, ip: 'card-refused-3', headers: { cookie }, body: { savedCardId: card.id } })).status).toBe(400);
  });
});

describe('the guest changes the way to pay while nothing was paid', () => {
  test('Pix to boleto to card: one payable charge at a time, the old one taken off the provider, the deadline follows the method, paid or too many changes are refused', async () => {
    await connectStripe();
    fakeStripe.clear();
    const guest = { phone: '(00) 97777-3201', cpf: buildValidCpf(7401), ip: 'method-a', name: 'Hospede Que Troca' };
    const cookie = await signUpGuest({ context, slug: SLUG, ...guest });
    const stranger = await signUpGuest({ context, slug: SLUG, phone: '(00) 97777-3202', cpf: buildValidCpf(7402), ip: 'method-b', name: 'Outro Hospede' });
    const { body, reservationId } = await holdOf(await siteHold({ method: 'pix', cookie }));
    const base = `/v1/public/${SLUG}/guests/me/reservations/${body.code}/payment`;
    const call = (params: { method: 'GET' | 'PUT' | 'POST'; path: string; cookie?: string; body?: unknown }) =>
      context.request({ method: params.method, path: params.path, ip: 'method-1', headers: { cookie: params.cookie ?? cookie }, ...(params.body ? { body: params.body } : {}) });

    const options = dataOf<{ current: string; allowed: string[]; changesLeft: number }>((await call({ method: 'GET', path: `${base}/methods` })).body);
    expect(options).toMatchObject({ current: 'pix', changesLeft: 3 });
    expect([...options.allowed].sort()).toEqual(['boleto', 'card']);
    expect((await call({ method: 'PUT', path: `${base}/method`, cookie: stranger, body: { paymentMethod: 'card' } })).status).toBe(404);
    expect((await call({ method: 'PUT', path: `${base}/method`, body: { paymentMethod: 'pix' } })).status).toBe(400);

    const holdBefore = (await rowOf(reservationId))?.holdExpiresAt?.getTime() ?? 0;
    const toBoleto = await call({ method: 'PUT', path: `${base}/method`, body: { paymentMethod: 'boleto' } });
    expect(toBoleto.status).toBe(200);
    const afterBoleto = await rowOf(reservationId);
    expect(afterBoleto?.paymentMethod).toBe('boleto');
    // The boleto holds the dates longer than Pix did.
    expect(afterBoleto?.holdExpiresAt?.getTime() ?? 0).toBeGreaterThan(holdBefore);
    let charges = await chargesOf(reservationId);
    expect(charges.map((charge) => [charge.kind, charge.status])).toEqual([['pix', 'failed']]);
    const timers = (await jobsOf(reservationId)).filter((job) => job.kind === 'expire_hold' && job.status === 'pending');
    expect(timers).toHaveLength(1);
    expect(timers[0]?.runAt.getTime()).toBe(afterBoleto?.holdExpiresAt?.getTime());

    // The boleto needs the payer data: typed here, it makes the second charge with its own key.
    const payer = { cpf: buildValidCpf(7403), address: { postalCode: '01001-000', street: 'Rua Fictícia', number: '10', city: 'Cidade Exemplo', state: 'SP' } };
    expect((await call({ method: 'POST', path: `${base}/boleto`, body: payer })).status).toBe(200);
    charges = await chargesOf(reservationId);
    expect(charges.map((charge) => [charge.kind, charge.status])).toEqual([['pix', 'failed'], ['boleto', 'pending']]);
    expect(charges[1]?.idempotency_key).toBe(`${reservationId}:deposit:1`);

    // Back to the quick window: a boleto voucher cannot be cancelled before it expires (Stripe refuses), so it stays at the provider but is hidden from the guest as replaced; the card charge is the only one to pay.
    expect((await call({ method: 'PUT', path: `${base}/method`, body: { paymentMethod: 'card' } })).status).toBe(200);
    expect((await rowOf(reservationId))?.holdExpiresAt?.getTime() ?? 0).toBeLessThan(afterBoleto?.holdExpiresAt?.getTime() ?? 0);
    charges = await chargesOf(reservationId);
    expect(charges.filter((charge) => charge.status === 'pending').map((charge) => charge.kind)).toEqual(['boleto', 'embedded']);
    expect(charges.filter((charge) => charge.status === 'failed').map((charge) => charge.kind)).toEqual(['pix']);
    const view = dataOf<GuestPaymentView>((await call({ method: 'GET', path: base })).body);
    expect(view.charges).toHaveLength(1);
    expect(view.charges[0]?.kind).toBe('embedded');
    // The Pix coupon is dropped with the Pix charge: card and boleto are charged the full amount, the screen shows no applied discount.
    const full = (await rowOf(reservationId))?.depositCents ?? 0;
    expect(charges.filter((charge) => charge.kind !== 'pix').map((charge) => Number(charge.amount_cents))).toEqual([full, full]);
    expect(view.charges[0]?.pixDiscountCents ?? 0).toBe(0);

    // Two changes left: pix and then the limit.
    expect((await call({ method: 'PUT', path: `${base}/method`, body: { paymentMethod: 'pix' } })).status).toBe(200);
    expect((await call({ method: 'PUT', path: `${base}/method`, body: { paymentMethod: 'card' } })).status).toBe(400);
    expect(dataOf<{ allowed: string[]; changesLeft: number }>((await call({ method: 'GET', path: `${base}/methods` })).body)).toMatchObject({ allowed: [], changesLeft: 0 });

    // Money involved: no change, whatever is left.
    const payerCookie = await signUpGuest({ context, slug: SLUG, phone: '(00) 97777-3203', cpf: buildValidCpf(7404), ip: 'method-c', name: 'Hospede Que Pagou' });
    const paid = await holdOf(await siteHold({ method: 'pix', cookie: payerCookie }));
    await database.execute(sql`UPDATE payment.charges SET status = 'approved' WHERE reference = ${`reservation:${paid.reservationId}`}`);
    const refused = await call({ method: 'PUT', cookie: payerCookie, path: `/v1/public/${SLUG}/guests/me/reservations/${paid.body.code}/payment/method`, body: { paymentMethod: 'card' } });
    expect(refused.status).toBe(409);
    expect((refused.body as { error: { code: string } }).error.code).toBe('PAYMENT_ALREADY_RECEIVED');
    expect((await rowOf(paid.reservationId))?.paymentMethod).toBe('pix');
  });
});

describe('billing profile: the CPF and the address the guest chose to keep fill the boleto form', () => {
  const profilePath = `/v1/public/${SLUG}/guests/me/billing-profile`;
  const address = { postalCode: '01001-000', street: 'Rua Guardada Fictícia', number: '77', city: 'Cidade Exemplo', state: 'sp' };
  const boletoPathOf = (code: string) => `/v1/public/${SLUG}/guests/me/reservations/${code}/payment/boleto`;
  const profileOf = async (cookie: string) => dataOf<{ hasCpf: boolean; cpfMasked: string | null; address: { street: string } | null; consentedAt: string | null }>((await context.request({ method: 'GET', path: profilePath, ip: 'profile-read', headers: { cookie } })).body);
  const storedProfile = (cpf: string) => database.execute<{ found: number }>(sql`SELECT count(*)::int AS found FROM guest_billing_profiles WHERE row_to_json(guest_billing_profiles)::text LIKE ${`%${cpf}%`} OR row_to_json(guest_billing_profiles)::text LIKE '%Guardada%'`);

  test('the account\'s own CPF is kept on its own; the address only with the guest\'s tick; both sealed and fill the next boleto', async () => {
    await connectStripe();
    const guest = { phone: '(00) 97777-3301', cpf: buildValidCpf(7401), ip: 'profile-a', name: 'Hospede Perfil Cobranca' };
    const cookie = await signUpGuest({ context, slug: SLUG, ...guest });
    const digits = guest.cpf.replace(/\D/g, '');
    expect(await profileOf(cookie)).toMatchObject({ hasCpf: false, cpfMasked: null, address: null, consentedAt: null });

    const { body } = await holdOf(await siteHold({ method: 'boleto', cookie }));
    // Nothing typed and nothing kept: the server asks instead of inventing it.
    expect((await context.request({ method: 'POST', path: boletoPathOf(body.code), ip: 'profile-1', headers: { cookie }, body: {} })).status).toBe(400);
    fakeStripe.clear();
    // The first boleto, typed once and the address not ticked: the account's own CPF is kept on its own, the address is not.
    const unticked = await context.request({ method: 'POST', path: boletoPathOf(body.code), ip: 'profile-1', headers: { cookie }, body: { cpf: guest.cpf, address } });
    expect(unticked.status).toBe(200);
    expect(await profileOf(cookie)).toMatchObject({ hasCpf: true, address: null });
    // With the tick on the address: it is kept too, sealed.
    const ticked = await holdOf(await siteHold({ method: 'boleto', cookie }));
    expect((await context.request({ method: 'POST', path: boletoPathOf(ticked.body.code), ip: 'profile-1b', headers: { cookie }, body: { cpf: guest.cpf, address, saveProfile: true } })).status).toBe(200);
    expect(await profileOf(cookie)).toMatchObject({ hasCpf: true, cpfMasked: expect.stringMatching(/^\*\*\*/), address: { street: 'Rua Guardada Fictícia' } });
    expect(JSON.stringify(await profileOf(cookie))).not.toContain(digits);
    expect((await storedProfile(digits))[0]?.found).toBe(0);

    // Next boleto: nothing to type, the kept data is used.
    const second = await holdOf(await siteHold({ method: 'boleto', cookie }));
    fakeStripe.clear();
    expect((await context.request({ method: 'POST', path: boletoPathOf(second.body.code), ip: 'profile-2', headers: { cookie }, body: {} })).status).toBe(200);
    const sent = fakeStripe.lastBodyOf(INTENTS);
    expect(sent?.get('payment_method_data[boleto][tax_id]')).toBe(digits);
    expect(sent?.get('payment_method_data[billing_details][address][postal_code]')).toBe('01001000');
  });

  test('another payer is one-off: typing someone else\'s CPF never overwrites or saves, and the profile cannot hold a CPF that is not the account\'s', async () => {
    await connectStripe();
    const guest = { phone: '(00) 97777-3302', cpf: buildValidCpf(7402), ip: 'profile-b', name: 'Hospede Outro Pagador' };
    const cookie = await signUpGuest({ context, slug: SLUG, ...guest });
    const other = buildValidCpf(7403).replace(/\D/g, '');
    const { body } = await holdOf(await siteHold({ method: 'boleto', cookie }));
    fakeStripe.clear();
    const issued = await context.request({ method: 'POST', path: boletoPathOf(body.code), ip: 'profile-3', headers: { cookie }, body: { cpf: other, address, saveProfile: true } });
    expect(issued.status).toBe(200);
    expect(fakeStripe.lastBodyOf(INTENTS)?.get('payment_method_data[boleto][tax_id]')).toBe(other);
    expect(await profileOf(cookie)).toMatchObject({ hasCpf: false, address: null });
    expect((await storedProfile(other))[0]?.found).toBe(0);

    const put = (payload: unknown) => context.request({ method: 'PUT', path: profilePath, ip: 'profile-4', headers: { cookie }, body: payload });
    expect((await put({ cpf: other, acceptsStorage: true })).status).toBe(400);
    expect((await put({ address, acceptsStorage: false })).status).toBe(400);
    expect((await put({ acceptsStorage: true })).status).toBe(400);
    expect((await put({ address, acceptsStorage: true })).status).toBe(200);
    expect((await profileOf(cookie)).address?.street).toBe('Rua Guardada Fictícia');
    // Another guest's session reaches only their own profile.
    const stranger = await signUpGuest({ context, slug: SLUG, phone: '(00) 97777-3303', cpf: buildValidCpf(7404), ip: 'profile-c', name: 'Hospede Estranho' });
    expect((await profileOf(stranger)).address).toBeNull();
    expect((await context.request({ method: 'GET', path: profilePath, ip: 'profile-5' })).status).toBe(401);
  });

  test('a CNPJ is accepted (check digits) and a company reservation brings its own CNPJ and address; nothing of a company is kept on the account', async () => {
    await connectStripe();
    const guest = { phone: '(00) 97777-3305', cpf: buildValidCpf(7406), ip: 'profile-e', name: 'Hospede Pedido Empresa' };
    const cookie = await signUpGuest({ context, slug: SLUG, ...guest });
    const { body } = await holdOf(await siteHold({ method: 'boleto', cookie }));
    const payerPath = `${boletoPathOf(body.code).replace('/payment/boleto', '/payment/boleto-payer')}`;
    expect(dataOf<{ kind: string }>((await context.request({ method: 'GET', path: payerPath, ip: 'profile-8', headers: { cookie } })).body).kind).toBe('person');
    // A wrong CNPJ is refused; a right one is a valid payer document.
    expect((await context.request({ method: 'POST', path: boletoPathOf(body.code), ip: 'profile-9', headers: { cookie }, body: { cpf: '11.222.333/0001-82', address } })).status).toBe(400);
    await database.execute(sql`UPDATE reservations SET billing_kind = 'company', billing_cnpj = '11222333000181', billing_legal_name = 'Empresa Exemplo Ltda',
      billing_address = ${JSON.stringify({ postalCode: '01001000', street: 'Avenida Empresa Fictícia', streetNumber: '10', complement: '', district: 'Centro', city: 'Cidade Exemplo', state: 'SP' })}::jsonb WHERE code = ${body.code}`);
    const company = dataOf<{ kind: string; cnpjMasked: string; legalName: string; cnpj?: string; address: { street: string } | null }>((await context.request({ method: 'GET', path: payerPath, ip: 'profile-8', headers: { cookie } })).body);
    expect(company).toMatchObject({ kind: 'company', cnpjMasked: '11.222.333/0001-81', legalName: 'Empresa Exemplo Ltda', address: { street: 'Avenida Empresa Fictícia' } });
    expect(company.cnpj).toBeUndefined();
    fakeStripe.clear();
    expect((await context.request({ method: 'POST', path: boletoPathOf(body.code), ip: 'profile-10', headers: { cookie }, body: { saveProfile: true } })).status).toBe(200);
    const sent = fakeStripe.lastBodyOf(INTENTS);
    expect(sent?.get('payment_method_data[boleto][tax_id]')).toBe('11222333000181');
    expect(sent?.get('payment_method_data[billing_details][address][line1]') ?? sent?.get('payment_method_data[billing_details][address][postal_code]')).toBeTruthy();
    expect(await profileOf(cookie)).toMatchObject({ hasCpf: false, address: null });
  });

  test('revoking and the account deletion request erase the CPF and the address at once, and the audit holds no value', async () => {
    const guest = { phone: '(00) 97777-3304', cpf: buildValidCpf(7405), ip: 'profile-d', name: 'Hospede Apaga Perfil' };
    const cookie = await signUpGuest({ context, slug: SLUG, ...guest });
    const put = await context.request({ method: 'PUT', path: profilePath, ip: 'profile-6', headers: { cookie }, body: { address, acceptsStorage: true } });
    expect(put.status).toBe(200);
    const removed = await context.request({ method: 'DELETE', path: profilePath, ip: 'profile-6', headers: { cookie } });
    expect(dataOf<{ hasCpf: boolean; address: unknown }>(removed.body)).toMatchObject({ hasCpf: false, address: null });

    await context.request({ method: 'PUT', path: profilePath, ip: 'profile-7', headers: { cookie }, body: { address, acceptsStorage: true } });
    expect((await profileOf(cookie)).address).not.toBeNull();
    expect((await context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests/me/data-deletion-request`, ip: 'profile-8', headers: { cookie } })).status).toBe(201);
    expect(await profileOf(cookie)).toMatchObject({ hasCpf: false, address: null });
    const audited = await database.execute<{ found: number }>(sql`SELECT count(*)::int AS found FROM audit_events WHERE action = 'guest_account.billing_profile_changed' AND (metadata::text LIKE '%Guardada%' OR metadata::text LIKE ${`%${guest.cpf.replace(/\D/g, '')}%`})`);
    expect(audited[0]?.found).toBe(0);
  });
});
