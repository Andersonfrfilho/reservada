// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { JobRecord } from '@adatechnology/job-queue-contracts';
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq, sql } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { companyPaymentConnections, reservations, tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PlaceHoldService } from '@/modules/reservations/placeHold.service';
import { PackagesService } from '@/modules/catalog/packages.service';
import type { GuestPaymentView, StaffPaymentView } from '@/modules/payments/reservationCharge.types';
import { createStaffUserModule } from '@/modules/staff/staffUserModule';
import { TenantsService } from '@/modules/tenants/tenants.service';
import { setLogSink } from '@/shared/logging/logger';

import { buildValidCpf } from './cpfFixture';
import { FAKE_BOLETO_LINE, FAKE_PIX_PAYLOAD, FAKE_REFUSED_CARD, startFakeAsaas } from './fakeAsaas';
import { buildExtraTenantParams, createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, signUpGuest, type TestContext } from './testApplication';

setDefaultTimeout(60_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const API_KEY = '$aact_hmlg_FAKE-sandbox-key-for-charge-tests-0001';
const WEBHOOK_TOKEN = 'webhook-token-for-charge-tests-0123456789abcdef';
const GUEST_NAME = 'Hóspede Cobrança Fictício';
const WEEKDAY_PRICING = { mode: 'weekday', weekdayPrices: [{ weekdays: [0, 1, 2, 3, 4], priceCents: 100_000 }, { weekdays: [5, 6], priceCents: 200_000 }] };
const MILLISECONDS_PER_DAY = 86_400_000;

type HoldResponse = { code: string; status: string; hold: { depositCents: number; totalCents: number } | null; payment?: GuestPaymentView };
type ChargeRow = { tenant_key: string; reference: string; purpose: string; kind: string; amount_cents: number; status: string; idempotency_key: string; provider_charge_id: string | null };

const fakeAsaas = startFakeAsaas();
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

async function connectAsaas(): Promise<void> {
  expect((await context.request({ method: 'PUT', path: '/v1/payments/connection', token: ownerToken, body: { apiKey: API_KEY, webhookToken: WEBHOOK_TOKEN } })).status).toBe(200);
  const tested = await context.request({ method: 'POST', path: '/v1/payments/connection/test', token: ownerToken });
  expect(dataOf<{ lastTestStatus: string }>(tested.body).lastTestStatus).toBe('valid');
}

beforeAll(async () => {
  context = await createTestContext({ paymentProviderFetch: fakeAsaas.fetch });
  ownerToken = await context.loginAsOwner();
  tenantId = (await database.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, SLUG)))[0]?.id ?? '';
  packageId = (await new PackagesService(createReservadaCatalogModule(database)).create({
    tenantId, input: { category: 'lodging', name: 'Chalé da cobrança', priceCents: null, priceNote: '', includes: '', capacity: '', notes: '', position: 0, isPaused: false },
  })).id;
  const rules = await context.request({ method: 'PUT', path: `/v1/package-rules/${packageId}`, token: ownerToken, body: { details: { pricing: WEEKDAY_PRICING }, resourceIds: [], holdsCheckoutDay: false } });
  expect(rules.status).toBe(204);
  expect((await context.request({ method: 'PUT', path: '/v1/company/booking-rules', token: ownerToken, body: { isPrepaidBookingEnabled: true, paymentPlan: 'deposit' } })).status).toBe(200);
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await fakeAsaas.stop();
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
    expect(fakeAsaas.requests).toHaveLength(0);
  });

  test('a saved but untested connection, a refused one, or a tested one without the webhook token does not charge either', async () => {
    expect((await context.request({ method: 'PUT', path: '/v1/payments/connection', token: ownerToken, body: { apiKey: API_KEY, webhookToken: WEBHOOK_TOKEN } })).status).toBe(200);
    const untested = await holdOf(await siteHold({ method: 'pix' }));
    expect(untested.body.payment).toBeUndefined();
    expect((await jobsOf(untested.reservationId)).map((job) => job.kind)).toEqual(['expire_hold']);
    await database.update(companyPaymentConnections).set({ lastTestStatus: 'rejected' }).where(eq(companyPaymentConnections.tenantId, tenantId));
    const rejected = await holdOf(await siteHold({ method: 'pix' }));
    expect(rejected.body.payment).toBeUndefined();
    expect(await chargesOf(rejected.reservationId)).toHaveLength(0);
    await database.update(companyPaymentConnections).set({ lastTestStatus: 'valid', sealedWebhookToken: null }).where(eq(companyPaymentConnections.tenantId, tenantId));
    const withoutToken = await holdOf(await siteHold({ method: 'pix' }));
    expect(withoutToken.body.payment).toBeUndefined();
    expect(await chargesOf(withoutToken.reservationId)).toHaveLength(0);
    expect(fakeAsaas.requests).toHaveLength(0);
  });
});

describe('a company with a tested connection and paid pre-reservations', () => {
  beforeAll(async () => { await connectAsaas(); });

  test('Pix: the deposit charge is born with the hold; the response carries only what the guest needs to pay', async () => {
    fakeAsaas.clear();
    const { body, reservationId } = await holdOf(await siteHold({ method: 'pix' }));
    expect(body.status).toBe('awaiting_payment');
    expect(body.payment?.state).toBe('ready');
    const [charge] = body.payment?.charges ?? [];
    expect(charge).toMatchObject({ purpose: 'deposit', kind: 'pix', status: 'pending', amountCents: body.hold?.depositCents, currency: 'BRL', pix: { copyPaste: FAKE_PIX_PAYLOAD }, paymentUrl: null, boleto: null });
    expect(charge?.dueAt).toBeTruthy();
    expect(Object.keys(charge ?? {}).sort()).toEqual(['amountCents', 'boleto', 'currency', 'dueAt', 'embedded', 'kind', 'paymentUrl', 'pix', 'purpose', 'status']);
    const text = JSON.stringify(body);
    for (const secret of ['pay_fake', 'cus_fake', 'idempotency', 'tenantKey', 'providerCharge', reservationId, tenantId, API_KEY]) expect(text).not.toContain(secret);
    const [row] = await chargesOf(reservationId);
    expect(row).toMatchObject({ tenant_key: tenantId, reference: `reservation:${reservationId}`, purpose: 'deposit', kind: 'pix', amount_cents: body.hold?.depositCents, status: 'pending', idempotency_key: `${reservationId}:deposit` });
    expect(fakeAsaas.lastBodyOf('/customers')).toMatchObject({ name: GUEST_NAME });
    expect(fakeAsaas.lastBodyOf('/payments')).toMatchObject({ billingType: 'PIX', value: (body.hold?.depositCents ?? 0) / 100 });
    const job = await chargeJobOf(reservationId);
    expect(job).toMatchObject({ status: 'pending', ownerRef: tenantId, payload: { tenantId, reservationId } });
    expect(Object.keys(job.payload).sort()).toEqual(['reservationId', 'tenantId']);
    expect(job.runAt.getTime()).toBeGreaterThan(Date.now() + 60_000);
  });

  test('card: a payment link paid in full, no customer needed; boleto with the form CPF: slip and line; deposit 100% charges the whole stay', async () => {
    fakeAsaas.clear();
    const card = await holdOf(await siteHold({ method: 'card' }));
    expect(card.body.payment?.charges[0]).toMatchObject({ kind: 'payment_link', purpose: 'deposit', amountCents: card.body.hold?.depositCents, paymentUrl: expect.stringContaining('sandbox.asaas.test/c/'), pix: null });
    expect(fakeAsaas.countOf('POST', '/customers')).toBe(0);
    expect(fakeAsaas.lastBodyOf('/paymentLinks')).toMatchObject({ billingType: 'CREDIT_CARD', chargeType: 'DETACHED', value: (card.body.hold?.depositCents ?? 0) / 100 });
    expect(fakeAsaas.lastBodyOf('/paymentLinks')).not.toHaveProperty('maxInstallmentCount');
    const boleto = await holdOf(await siteHold({ method: 'boleto' }));
    expect(boleto.body.payment?.charges[0]).toMatchObject({ kind: 'boleto', amountCents: boleto.body.hold?.depositCents, boleto: { identificationField: FAKE_BOLETO_LINE, url: expect.stringContaining('.pdf') } });
    const customer = fakeAsaas.lastBodyOf('/customers');
    expect(String(customer?.['cpfCnpj'])).toMatch(/^\d{11}$/);
    const dueDate = String(fakeAsaas.lastBodyOf('/payments')?.['dueDate']);
    const expectedDue = new Date(Date.now() + 3 * MILLISECONDS_PER_DAY - 3 * 3_600_000).toISOString().slice(0, 10);
    expect(dueDate).toBe(expectedDue);
    expect((await context.request({ method: 'PUT', path: '/v1/company/booking-rules', token: ownerToken, body: { isPrepaidBookingEnabled: true, paymentPlan: 'full', depositPercent: 50 } })).status).toBe(200);
    const full = await holdOf(await siteHold({ method: 'pix' }));
    expect(full.body.payment?.charges[0]).toMatchObject({ purpose: 'full', amountCents: full.body.hold?.totalCents });
    expect(full.body.hold?.depositCents).toBe(full.body.hold?.totalCents);
    expect((await chargesOf(full.reservationId))[0]).toMatchObject({ purpose: 'full', idempotency_key: `${full.reservationId}:full` });
    expect((await context.request({ method: 'PUT', path: '/v1/company/booking-rules', token: ownerToken, body: { isPrepaidBookingEnabled: true, paymentPlan: 'deposit', depositPercent: 50 } })).status).toBe(200);
  });

  test('boleto is refused when the check-in is inside the configured minimum: no hold, no charge, no call', async () => {
    fakeAsaas.clear();
    const checkIn = new Date(Date.now() + 3 * MILLISECONDS_PER_DAY).toISOString().slice(0, 10);
    const checkOut = new Date(Date.now() + 5 * MILLISECONDS_PER_DAY).toISOString().slice(0, 10);
    const response = await siteHold({ method: 'boleto', dates: { checkIn, checkOut } });
    expect(response.status).toBe(400);
    expect(fakeAsaas.requests).toHaveLength(0);
  });

  test('a retry never creates a second charge: repeated and concurrent attempts and the durable job all find the same one', async () => {
    const { reservationId } = await holdOf(await siteHold({ method: 'pix' }));
    fakeAsaas.clear();
    const { reservationCharges } = context.application.services;
    const outcomes = await Promise.all(Array.from({ length: 5 }, () => reservationCharges.ensureCharge({ tenantId, reservationId })));
    expect(outcomes.every((outcome) => outcome === 'existing')).toBe(true);
    const job = await runChargeJob(reservationId);
    expect(job.status).toBe('done');
    expect(await chargesOf(reservationId)).toHaveLength(1);
    expect(fakeAsaas.countOf('POST', '/payments')).toBe(0);
    expect(fakeAsaas.countOf('POST', '/customers')).toBe(0);
  });

  test('the hold is created even when the provider is down: the charge goes to the durable retry and the status says so; later it is made once', async () => {
    fakeAsaas.setMode('down');
    const { body, reservationId } = await holdOf(await siteHold({ method: 'pix' }));
    expect(body).toMatchObject({ status: 'awaiting_payment', payment: { state: 'charge_pending', charges: [] } });
    expect(await chargesOf(reservationId)).toHaveLength(0);
    expect((await rowOf(reservationId))?.status).toBe('awaiting_payment');

    const retried = await runChargeJob(reservationId);
    expect(retried).toMatchObject({ status: 'pending', attempts: 1 });
    expect(retried.lastError).toBeTruthy();
    expect(retried.nextRunAt.getTime()).toBeGreaterThan(Date.now());
    const staff = dataOf<StaffPaymentView>((await context.request({ method: 'GET', path: `/v1/reservations/${reservationId}/payment`, token: ownerToken })).body);
    expect(staff).toMatchObject({ state: 'charge_pending', charges: [], creation: { attempts: 1, maxAttempts: 5 } });

    fakeAsaas.setMode('ok');
    fakeAsaas.clear();
    expect((await runChargeJob(reservationId)).status).toBe('done');
    expect(await chargesOf(reservationId)).toHaveLength(1);
    expect(fakeAsaas.countOf('POST', '/payments')).toBe(1);
    const after = dataOf<StaffPaymentView>((await context.request({ method: 'GET', path: `/v1/reservations/${reservationId}/payment`, token: ownerToken })).body);
    expect(after).toMatchObject({ state: 'ready', creation: null });
  });

  test('a refusal that will not improve ends the job failed for the team to see; the hold stays', async () => {
    fakeAsaas.setMode('rejects');
    const { body, reservationId } = await holdOf(await siteHold({ method: 'pix' }));
    expect(body.payment?.state).toBe('charge_pending');
    const failed = await runChargeJob(reservationId);
    expect(failed).toMatchObject({ status: 'failed', attempts: 1 });
    expect(failed.lastError).toContain('charge refused');
    expect(failed.lastError).not.toContain(GUEST_NAME);
    const staff = dataOf<StaffPaymentView>((await context.request({ method: 'GET', path: `/v1/reservations/${reservationId}/payment`, token: ownerToken })).body);
    expect(staff).toMatchObject({ state: 'charge_failed', charges: [], creation: null, failureReason: 'PAYMENT_CONFIG_INVALID' });
    expect(JSON.stringify(staff)).not.toContain('dados do cliente');
    expect((await rowOf(reservationId))?.status).toBe('awaiting_payment');
    fakeAsaas.setMode('ok');
  });

  test('a boleto placed without a CPF (panel, robot) cannot be made by the provider: it fails visibly instead of inventing a document', async () => {
    fakeAsaas.clear();
    const placed = await panelHold('boleto');
    expect(placed.isHold).toBe(true);
    expect(placed.payment).toMatchObject({ state: 'charge_pending', charges: [] });
    expect(fakeAsaas.countOf('POST', '/payments')).toBe(0);
    const failed = await runChargeJob(placed.reservation.id);
    expect(failed).toMatchObject({ status: 'failed' });
    expect(failed.lastError).toContain('PAYMENT_CONFIG_INVALID');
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
    fakeAsaas.clear();
    const job = await chargeJobOf(reservationId);
    await context.application.reservationJobs.queue.reschedule({ idempotencyKey: job.idempotencyKey, runAt: new Date() });
    await Promise.all([context.application.reservationJobs.worker.runOnce(), context.application.reservationJobs.worker.runOnce()]);
    expect(await chargesOf(reservationId)).toHaveLength(1);
    expect(fakeAsaas.countOf('POST', '/payments')).toBe(1);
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
    fakeAsaas.clear();
    fakeAsaas.setWriteDelay(1500);
    const startedAt = Date.now();
    const placed = await impatient.holdOrRequest({
      tenantId, channel: 'panel', ip: '127.0.0.1', paymentMethod: 'pix',
      input: { kind: 'lodging', packageId, guestName: GUEST_NAME, guestPhone: `00980${String(counter).padStart(6, '0')}`, guestEmail: null, ...nextDates(), guests: 2, adults: 2, children: 0, childrenAges: [], notes: '' },
    });
    fakeAsaas.setWriteDelay(0);
    expect(Date.now() - startedAt).toBeLessThan(1400);
    expect(placed.payment).toMatchObject({ state: 'charge_pending', charges: [] });
    const reservationId = placed.reservation.id;
    await new Promise((resolve) => setTimeout(resolve, 2500));
    expect(await chargesOf(reservationId)).toHaveLength(1);
    const job = await runChargeJob(reservationId);
    expect(job.status).toBe('done');
    expect(await chargesOf(reservationId)).toHaveLength(1);
    expect(fakeAsaas.countOf('POST', '/payments')).toBe(1);
  });

  test('the provider already holds the payment (the answer was lost): ensureCharge finds it by reference, makes no new payment and stores one local row', async () => {
    const first = await holdOf(await siteHold({ method: 'pix' }));
    const sent = String(fakeAsaas.lastBodyOf('/payments')?.['externalReference']);
    expect(sent).toContain(first.reservationId);
    fakeAsaas.setMode('down');
    const second = await holdOf(await siteHold({ method: 'pix' }));
    fakeAsaas.setMode('ok');
    expect(await chargesOf(second.reservationId)).toHaveLength(0);
    fakeAsaas.seedPayment(sent.split(first.reservationId).join(second.reservationId), (second.body.hold?.depositCents ?? 0) / 100);
    fakeAsaas.clear();
    expect(await context.application.services.reservationCharges.ensureCharge({ tenantId, reservationId: second.reservationId })).toBe('created');
    expect(fakeAsaas.countOf('POST', '/payments')).toBe(0);
    expect(await chargesOf(second.reservationId)).toHaveLength(1);
    expect(await context.application.services.reservationCharges.ensureCharge({ tenantId, reservationId: second.reservationId })).toBe('existing');
    expect(await chargesOf(second.reservationId)).toHaveLength(1);
  });

  test('a provider message that echoes the guest CPF and e-mail reaches neither a log line nor the job nor the team view', async () => {
    const cpf = buildValidCpf(900);
    const mail = 'hospede.exposto@example.invalid';
    const lines: string[] = [];
    setLogSink((line) => lines.push(line));
    fakeAsaas.setRejectDescription(`CPF ${cpf} invalido para ${mail}`);
    fakeAsaas.setMode('rejects');
    const { reservationId } = await holdOf(await siteHold({ method: 'pix' }));
    const failed = await runChargeJob(reservationId);
    fakeAsaas.setMode('ok');
    fakeAsaas.setRejectDescription('dados do cliente invalidos');
    setLogSink(undefined);
    const staff = await context.request({ method: 'GET', path: `/v1/reservations/${reservationId}/payment`, token: ownerToken });
    for (const echoed of [cpf, cpf.replace(/\D/g, ''), mail]) {
      expect(lines.join('\n')).not.toContain(echoed);
      expect(failed.lastError ?? '').not.toContain(echoed);
      expect(JSON.stringify(staff.body)).not.toContain(echoed);
    }
    expect(lines.join('\n')).toContain('charge left to the retry job');
  });

  test('a declined card keeps the pre-reservation: the hold, its deadline and its timer stay; the failed charge is no longer offered', async () => {
    const { reservationId } = await holdOf(await siteHold({ method: 'card' }));
    expect((await runChargeJob(reservationId)).status).toBe('done');
    await database.execute(sql`UPDATE payment.charges SET status = 'failed', status_reason = 'declined' WHERE reference = ${`reservation:${reservationId}`}`);
    const row = await rowOf(reservationId);
    expect(row?.status).toBe('awaiting_payment');
    expect((await jobsOf(reservationId)).find((job) => job.kind === 'expire_hold')?.status).toBe('pending');
    const staff = dataOf<StaffPaymentView>((await context.request({ method: 'GET', path: `/v1/reservations/${reservationId}/payment`, token: ownerToken })).body);
    expect(staff.charges).toHaveLength(1);
    expect(staff.charges[0]).toMatchObject({ status: 'failed', kind: 'payment_link' });
    expect(staff.state).toBe('none');
  });

  test('the timer does nothing once the hold is closed: no call to the provider, no charge', async () => {
    fakeAsaas.setMode('down');
    const { reservationId } = await holdOf(await siteHold({ method: 'pix' }));
    fakeAsaas.setMode('ok');
    fakeAsaas.clear();
    await database.update(reservations).set({ status: 'expired' }).where(eq(reservations.id, reservationId));
    expect((await runChargeJob(reservationId)).status).toBe('done');
    expect(fakeAsaas.requests).toHaveLength(0);
    expect(await chargesOf(reservationId)).toHaveLength(0);
  });

  test('the company stops charging after the hold: the job ends failed with a stable reason instead of a silent done, unless a charge already exists', async () => {
    fakeAsaas.setMode('down');
    const { reservationId } = await holdOf(await siteHold({ method: 'pix' }));
    fakeAsaas.setMode('ok');
    await database.update(companyPaymentConnections).set({ lastTestStatus: 'rejected' }).where(eq(companyPaymentConnections.tenantId, tenantId));
    fakeAsaas.clear();
    const failed = await runChargeJob(reservationId);
    expect(failed).toMatchObject({ status: 'failed' });
    expect(failed.lastError).toContain('charge unavailable: PAYMENT_CONNECTION_UNAVAILABLE');
    expect(fakeAsaas.requests).toHaveLength(0);
    const staff = dataOf<StaffPaymentView>((await context.request({ method: 'GET', path: `/v1/reservations/${reservationId}/payment`, token: ownerToken })).body);
    expect(staff).toMatchObject({ state: 'charge_failed', failureReason: 'PAYMENT_CONNECTION_UNAVAILABLE' });
    await database.update(companyPaymentConnections).set({ lastTestStatus: 'valid' }).where(eq(companyPaymentConnections.tenantId, tenantId));
    const withCharge = await holdOf(await siteHold({ method: 'pix' }));
    await database.update(companyPaymentConnections).set({ lastTestStatus: 'rejected' }).where(eq(companyPaymentConnections.tenantId, tenantId));
    expect((await runChargeJob(withCharge.reservationId)).status).toBe('done');
    await database.update(companyPaymentConnections).set({ lastTestStatus: 'valid' }).where(eq(companyPaymentConnections.tenantId, tenantId));
  });

  test('converting a pending request into a hold charges it too', async () => {
    expect((await context.request({ method: 'PUT', path: '/v1/company/booking-rules', token: ownerToken, body: { isPrepaidBookingEnabled: false } })).status).toBe(200);
    const pending = await holdOf(await siteHold());
    expect(pending.body.status).toBe('pending');
    expect((await context.request({ method: 'PUT', path: '/v1/company/booking-rules', token: ownerToken, body: { isPrepaidBookingEnabled: true, paymentPlan: 'deposit' } })).status).toBe(200);
    const converted = await context.request({ method: 'POST', path: `/v1/reservations/${pending.reservationId}/hold`, token: ownerToken, body: { paymentMethod: 'pix' } });
    expect(converted.status).toBe(200);
    const staff = dataOf<StaffPaymentView>((await context.request({ method: 'GET', path: `/v1/reservations/${pending.reservationId}/payment`, token: ownerToken })).body);
    expect(staff.state).toBe('ready');
    expect(staff.charges[0]).toMatchObject({ purpose: 'deposit', kind: 'pix', amountCents: (await rowOf(pending.reservationId))?.depositCents });
  });

  test('ids only: nothing of the guest reaches a log line or a job', async () => {
    const lines: string[] = [];
    setLogSink((line) => lines.push(line));
    fakeAsaas.setMode('down');
    const { reservationId, body } = await holdOf(await siteHold({ method: 'pix' }));
    await runChargeJob(reservationId);
    fakeAsaas.setMode('ok');
    await runChargeJob(reservationId);
    setLogSink(undefined);
    const logged = lines.join('\n');
    expect(logged).toContain('reservation-charge');
    for (const personal of [GUEST_NAME, 'example.invalid', '00977', FAKE_PIX_PAYLOAD, API_KEY, 'cpfCnpj', body.code]) expect(logged).not.toContain(personal);
    for (const job of await jobsOf(reservationId)) expect(JSON.stringify(job.payload)).not.toContain('Hóspede');
  });
});

describe('who may read a charge (BOLA)', () => {
  test('staff: only the reservation of the token company; another company gets 404 and the provider is never asked', async () => {
    const { reservationId } = await holdOf(await siteHold({ method: 'pix' }));
    const otherToken = await tokenOfNewOwner('outra-cobranca');
    fakeAsaas.clear();
    expect((await context.request({ method: 'GET', path: `/v1/reservations/${reservationId}/payment`, token: otherToken })).status).toBe(404);
    expect((await context.request({ method: 'GET', path: `/v1/reservations/${reservationId}/payment` })).status).toBe(401);
    const own = await context.request({ method: 'GET', path: `/v1/reservations/${reservationId}/payment`, token: ownerToken });
    expect(own.status).toBe(200);
    expect(JSON.stringify(own.body)).not.toContain('providerChargeId');
    expect(fakeAsaas.requests).toHaveLength(0);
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
    expect(view.charges[0]).toMatchObject({ kind: 'pix', pix: { copyPaste: FAKE_PIX_PAYLOAD } });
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

describe('card typed on the site: paid there, never stored', () => {
  const APPROVED_CARD = '5162306219378829';
  const cardBody = (params: { readonly token: string; readonly number: string }) => ({
    token: params.token, card: { holderName: 'TITULAR FICTICIO', number: params.number, expiryMonth: '12', expiryYear: '2035', cvv: '123' }, document: buildValidCpf(901), postalCode: '01001-000', addressNumber: '10',
  });

  test('a refusal says why (without digits) and leaves the charge open; the approved card pays the same charge once, removes the link and never lands in the database', async () => {
    await connectAsaas();
    const placed = await siteHold({ method: 'card' });
    const { body, reservationId } = await holdOf(placed);
    const token = (dataOf<{ statusToken: string }>(placed.body)).statusToken;
    const path = `/v1/public/${SLUG}/reservation-requests/${body.code}/payment/card`;
    expect((await context.request({ method: 'POST', path, ip: 'card-1', body: cardBody({ token: 'x', number: APPROVED_CARD }) })).status).toBe(404);
    const invalid = await context.request({ method: 'POST', path, ip: 'card-1', body: cardBody({ token, number: '4111111111111112' }) });
    expect(invalid.status).toBe(400);
    const refused = await context.request({ method: 'POST', path, ip: 'card-1', body: cardBody({ token, number: FAKE_REFUSED_CARD }) });
    expect(refused.status).toBe(402);
    const refusal = (refused.body as { error: { code: string; message: string } }).error;
    expect(refusal.code).toBe('CARD_PAYMENT_REFUSED');
    expect(refusal.message).toContain('Transação não autorizada');
    expect(refusal.message).not.toMatch(/\d{4}/);
    expect((await chargesOf(reservationId))[0]?.status).toBe('pending');
    fakeAsaas.clear();
    const approved = await context.request({ method: 'POST', path, ip: 'card-1', body: cardBody({ token, number: APPROVED_CARD }) });
    expect(approved.status).toBe(200);
    expect(dataOf<{ outcome: string; savedCard: unknown }>(approved.body)).toEqual({ outcome: 'approved', savedCard: null });
    const [charge] = await chargesOf(reservationId);
    const sent = fakeAsaas.lastBodyOf('/payments');
    expect(sent).toMatchObject({ billingType: 'CREDIT_CARD', value: (charge?.amount_cents ?? 0) / 100, externalReference: `reservation:${reservationId}#${charge?.idempotency_key}`, remoteIp: 'card-1' });
    expect(fakeAsaas.deletedIds).toContain((charge?.provider_charge_id ?? '').replace('link:', ''));
    // A repeat (lost answer, double click) finds the payment instead of charging again.
    fakeAsaas.clear();
    expect((await context.request({ method: 'POST', path, ip: 'card-1', body: cardBody({ token, number: APPROVED_CARD }) })).status).toBe(200);
    expect(fakeAsaas.countOf('POST', '/payments')).toBe(0);
    const audit = await database.execute<{ metadata: unknown }>(sql`SELECT metadata FROM audit_events WHERE target_id = ${reservationId} AND action = 'reservation.card_payment_on_site' ORDER BY created_at`);
    expect(audit.map((row) => row.metadata)).toEqual([{ outcome: 'refused', savedCard: false }, { outcome: 'approved', savedCard: false }, { outcome: 'approved', savedCard: false }]);
    const leaks = await database.execute<{ count: number }>(sql`SELECT count(*)::int AS count FROM audit_events WHERE metadata::text LIKE ${`%${APPROVED_CARD.slice(-8)}%`}`);
    expect(leaks[0]?.count).toBe(0);
  });

  test('saving the card: only for the signed-in owner; the next purchase pays with it by default, without the number; removing it ends it', async () => {
    await connectAsaas();
    const owner = { phone: '(00) 97777-2001', cpf: buildValidCpf(7101), ip: 'card-save-a', name: 'Hospede Do Cartao' };
    const stranger = { phone: '(00) 97777-2002', cpf: buildValidCpf(7102), ip: 'card-save-b', name: 'Hospede Sem Cartao' };
    const ownerCookie = await signUpGuest({ context, slug: SLUG, ...owner });
    const strangerCookie = await signUpGuest({ context, slug: SLUG, ...stranger });
    const cards = (cookie: string | undefined) => context.request({ method: 'GET', path: `/v1/public/${SLUG}/guests/me/cards`, ip: 'card-save-list', ...(cookie ? { headers: { cookie } } : {}) });

    // Without a session the box is ignored: the card is charged and nothing is saved.
    const anonymous = await siteHold({ method: 'card' });
    const anonymousCode = (await holdOf(anonymous)).body.code;
    const anonymousToken = (dataOf<{ statusToken: string }>(anonymous.body)).statusToken;
    const paidAnonymously = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/reservation-requests/${anonymousCode}/payment/card`, ip: 'card-save-0', body: { ...cardBody({ token: anonymousToken, number: APPROVED_CARD }), saveCard: true } });
    expect(paidAnonymously.status).toBe(200);
    expect(dataOf<{ savedCard: unknown }>(paidAnonymously.body).savedCard).toBeNull();
    expect((await database.execute<{ count: number }>(sql`SELECT count(*)::int AS count FROM payment.saved_cards`))[0]?.count).toBe(0);

    const first = await siteHold({ method: 'card', cookie: ownerCookie });
    const { body: firstBody } = await holdOf(first);
    const firstToken = (dataOf<{ statusToken: string }>(first.body)).statusToken;

    // Signed in, paying the hold just made: the card is saved and becomes the default.
    const saved = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/reservation-requests/${firstBody.code}/payment/card`, ip: 'card-save-1', headers: { cookie: ownerCookie }, body: { ...cardBody({ token: firstToken, number: APPROVED_CARD }), saveCard: true } });
    expect(saved.status).toBe(200);
    const savedCard = dataOf<{ savedCard: { id: string; last4: string; brand: string; isDefault: boolean } }>(saved.body).savedCard;
    expect(savedCard).toMatchObject({ last4: '8829', brand: 'mastercard', isDefault: true });
    const listed = await cards(ownerCookie);
    expect(listed.status).toBe(200);
    expect(JSON.stringify(listed.body)).not.toContain('tok_fake');
    expect(dataOf<{ id: string }[]>(listed.body).map((card) => card.id)).toEqual([savedCard.id]);
    expect(dataOf<unknown[]>((await cards(strangerCookie)).body)).toHaveLength(0);
    expect((await cards(undefined)).status).toBe(401);
    // The token is sealed in the database, never in clear.
    const rows = await database.execute<{ token: string }>(sql`SELECT token FROM payment.saved_cards`);
    expect(rows.every((row) => !row.token.includes('tok_fake'))).toBe(true);

    // Next purchase from "Minha conta": the saved card pays without number, CVV or document.
    const second = await holdOf(await siteHold({ method: 'card', cookie: ownerCookie }));
    fakeAsaas.clear();
    const savedPath = `/v1/public/${SLUG}/guests/me/reservations/${second.body.code}/payment/saved-card`;
    expect((await context.request({ method: 'POST', path: savedPath, ip: 'card-save-2', headers: { cookie: strangerCookie }, body: { savedCardId: savedCard.id } })).status).toBe(404);
    const paid = await context.request({ method: 'POST', path: savedPath, ip: 'card-save-2', headers: { cookie: ownerCookie }, body: { savedCardId: savedCard.id } });
    expect(paid.status).toBe(200);
    expect(fakeAsaas.lastBodyOf('/payments')).toMatchObject({ billingType: 'CREDIT_CARD', creditCardToken: expect.stringMatching(/^tok_fake_8829/) });
    expect(fakeAsaas.lastBodyOf('/payments')?.['creditCard']).toBeUndefined();

    // A stranger cannot remove it; the owner can, and then it no longer pays.
    expect((await context.request({ method: 'DELETE', path: `/v1/public/${SLUG}/guests/me/cards/${savedCard.id}`, ip: 'card-save-3', headers: { cookie: strangerCookie } })).status).toBe(404);
    expect((await context.request({ method: 'DELETE', path: `/v1/public/${SLUG}/guests/me/cards/${savedCard.id}`, ip: 'card-save-3', headers: { cookie: ownerCookie } })).status).toBe(204);
    expect(dataOf<unknown[]>((await cards(ownerCookie)).body)).toHaveLength(0);
    const third = await holdOf(await siteHold({ method: 'card', cookie: ownerCookie }));
    expect((await context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests/me/reservations/${third.body.code}/payment/saved-card`, ip: 'card-save-4', headers: { cookie: ownerCookie }, body: { savedCardId: savedCard.id } })).status).toBe(404);
    const removedRows = await database.execute<{ token: string | null }>(sql`SELECT token FROM payment.saved_cards WHERE id = ${savedCard.id}`);
    expect(removedRows[0]?.token).toBeNull();

    // Asking to erase the account takes every saved card at once, without waiting for the team.
    const resaved = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests/me/reservations/${third.body.code}/payment/card`, ip: 'card-save-5', headers: { cookie: ownerCookie }, body: { ...cardBody({ token: '', number: APPROVED_CARD }), saveCard: true } });
    expect(resaved.status).toBe(200);
    expect(dataOf<unknown[]>((await cards(ownerCookie)).body)).toHaveLength(1);
    expect((await context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests/me/data-deletion-request`, ip: 'card-save-6', headers: { cookie: ownerCookie } })).status).toBe(201);
    expect(dataOf<unknown[]>((await cards(ownerCookie)).body)).toHaveLength(0);
    const erased = await database.execute<{ count: number }>(sql`SELECT count(*)::int AS count FROM payment.saved_cards WHERE token IS NOT NULL`);
    expect(erased[0]?.count).toBe(0);
  });

  test('a Pix reservation has no card to pay; the boleto view brings its bar code and no Asaas page', async () => {
    const pix = await siteHold({ method: 'pix' });
    const { body } = await holdOf(pix);
    const token = (dataOf<{ statusToken: string }>(pix.body)).statusToken;
    const response = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/reservation-requests/${body.code}/payment/card`, ip: 'card-2', body: cardBody({ token, number: APPROVED_CARD }) });
    expect(response.status).toBe(400);
    const boleto = await holdOf(await siteHold({ method: 'boleto' }));
    expect(boleto.body.payment?.charges[0]).toMatchObject({ kind: 'boleto', paymentUrl: null, boleto: { barCode: expect.stringMatching(/^\d{44}$/) } });
  });
});
