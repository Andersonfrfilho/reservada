// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq, sql } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { reservations, tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';

import { buildValidCpf } from './cpfFixture';
import { startFakeAsaas } from './fakeAsaas';
import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, signUpGuest, type TestContext } from './testApplication';

setDefaultTimeout(60_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const API_KEY = '$aact_hmlg_FAKE-sandbox-key-for-guest-state-tests-0001';
const WEBHOOK_TOKEN = 'webhook-token-for-guest-state-tests-0123456789abcdef';
const WEEKDAY_PRICING = { mode: 'weekday', weekdayPrices: [{ weekdays: [0, 1, 2, 3, 4], priceCents: 100_000 }, { weekdays: [5, 6], priceCents: 200_000 }] };
const MILLISECONDS_PER_DAY = 86_400_000;
const GUEST_PHONE = '00955000001';

type GuestListItem = { code: string; status: string; paymentMethod: string | null; holdExpiresAt: string | null; paymentOutcome: string | null };
type GuestHold = { code: string; paymentId: string; externalReference: string; depositCents: number };

const fakeAsaas = startFakeAsaas();
let context: TestContext;
let ownerToken = '';
let tenantId = '';
let packageId = '';
let guestCookie = '';
let counter = 0;

const runWorker = () => context.application.reservationJobs.worker.runOnce();
const rowOfCode = async (code: string) => (await database.select().from(reservations).where(eq(reservations.code, code)))[0];

async function placeGuestHold(): Promise<GuestHold> {
  counter += 1;
  const start = new Date(Date.UTC(2034, 0, 1) + counter * 3 * MILLISECONDS_PER_DAY);
  const response = await context.request({
    method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: `guest-state-${counter}`, headers: { cookie: guestCookie },
    body: {
      kind: 'lodging', packageId, guestName: 'Hóspede Estado Fictício', guestPhone: GUEST_PHONE, guestEmail: 'estado@example.invalid',
      checkIn: start.toISOString().slice(0, 10), checkOut: new Date(start.getTime() + 2 * MILLISECONDS_PER_DAY).toISOString().slice(0, 10),
      guests: 2, notes: '', guestCpf: buildValidCpf(950), acceptsPrivacy: true, paymentMethod: 'pix',
    },
  });
  expect(response.status).toBe(201);
  const body = dataOf<{ code: string; hold: { depositCents: number } }>(response.body);
  const reservationId = (await rowOfCode(body.code))?.id ?? '';
  const created = fakeAsaas.requests.filter((request) => request.method === 'POST' && request.path === '/payments').at(-1)?.body ?? {};
  const charge = (await database.execute<{ provider_charge_id: string }>(sql`SELECT provider_charge_id FROM payment.charges WHERE reference = ${`reservation:${reservationId}`}`))[0];
  return { code: body.code, paymentId: charge?.provider_charge_id ?? '', externalReference: String(created['externalReference']), depositCents: body.hold.depositCents };
}

async function sendNotice(hold: GuestHold, event: string, accountStatus: string): Promise<void> {
  fakeAsaas.markPaid(hold.paymentId, accountStatus);
  counter += 1;
  const response = await context.request({
    method: 'POST', path: `/v1/webhooks/payments/asaas/${tenantId}`, ip: 'asaas-guest-state', headers: { 'asaas-access-token': WEBHOOK_TOKEN },
    body: { id: `evt_guest_${counter}_${Date.now()}`, event, dateCreated: '2034-01-01 10:00:00', payment: { id: hold.paymentId, value: hold.depositCents / 100, billingType: 'PIX', externalReference: hold.externalReference } },
  });
  expect(response.status).toBe(200);
  await runWorker();
}

const paymentStateOf = async (code: string): Promise<string> => dataOf<{ state: string }>((await context.request({
  method: 'GET', path: `/v1/public/${SLUG}/guests/me/reservations/${code}/payment`, ip: `guest-state-read-${counter += 1}`, headers: { cookie: guestCookie },
})).body).state;
const listOf = async (): Promise<GuestListItem[]> => dataOf<GuestListItem[]>((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/guests/me/reservations`, headers: { cookie: guestCookie } })).body);
const itemOf = async (code: string): Promise<GuestListItem | undefined> => (await listOf()).find((item) => item.code === code);

beforeAll(async () => {
  context = await createTestContext({ paymentProviderFetch: fakeAsaas.fetch });
  ownerToken = await context.loginAsOwner();
  tenantId = (await database.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, SLUG)))[0]?.id ?? '';
  packageId = (await new PackagesService(createReservadaCatalogModule(database)).create({
    tenantId, input: { category: 'lodging', name: 'Chalé do estado', priceCents: null, priceNote: '', includes: '', capacity: '', notes: '', position: 0, isPaused: false },
  })).id;
  expect((await context.request({ method: 'PUT', path: `/v1/package-rules/${packageId}`, token: ownerToken, body: { details: { pricing: WEEKDAY_PRICING }, resourceIds: [], holdsCheckoutDay: false } })).status).toBe(204);
  expect((await context.request({ method: 'PUT', path: '/v1/company/booking-rules', token: ownerToken, body: { isPrepaidBookingEnabled: true, paymentPlan: 'deposit' } })).status).toBe(200);
  expect((await context.request({ method: 'PUT', path: '/v1/payments/connection', token: ownerToken, body: { apiKey: API_KEY, webhookToken: WEBHOOK_TOKEN } })).status).toBe(200);
  expect(dataOf<{ lastTestStatus: string }>((await context.request({ method: 'POST', path: '/v1/payments/connection/test', token: ownerToken })).body).lastTestStatus).toBe('valid');
  guestCookie = await signUpGuest({ context, slug: SLUG, phone: GUEST_PHONE, cpf: buildValidCpf(950), ip: 'guest-state-signup', name: 'Hóspede Estado Fictício' });
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await fakeAsaas.stop();
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

describe('the guest reads the same story on the payment route and on the reservation list', () => {
  test('waiting for payment: the list carries the method and the deadline, no outcome yet', async () => {
    const hold = await placeGuestHold();
    expect(await paymentStateOf(hold.code)).toBe('ready');
    const item = await itemOf(hold.code);
    expect(item).toMatchObject({ status: 'awaiting_payment', paymentMethod: 'pix', paymentOutcome: null });
    expect(item?.holdExpiresAt).toBe((await rowOfCode(hold.code))?.holdExpiresAt?.toISOString() ?? '');
  });

  test('approved and not settled: the guest route says clearing and the list says received', async () => {
    const hold = await placeGuestHold();
    await sendNotice(hold, 'PAYMENT_CONFIRMED', 'CONFIRMED');
    expect((await rowOfCode(hold.code))?.status).toBe('payment_confirming');
    expect(await paymentStateOf(hold.code)).toBe('clearing');
    expect(await itemOf(hold.code)).toMatchObject({ status: 'payment_confirming', paymentOutcome: 'received' });
  });

  test('refunded while still confirming: the route says refunded, the list says issue, nothing is left to wait for', async () => {
    const hold = await placeGuestHold();
    await sendNotice(hold, 'PAYMENT_CONFIRMED', 'CONFIRMED');
    await sendNotice(hold, 'PAYMENT_REFUNDED', 'REFUNDED');
    expect((await rowOfCode(hold.code))?.status).toBe('payment_confirming');
    expect(await paymentStateOf(hold.code)).toBe('refunded');
    expect(await itemOf(hold.code)).toMatchObject({ status: 'payment_confirming', paymentOutcome: 'issue' });
  });

  test('settled: paid on the route, received on the list', async () => {
    const hold = await placeGuestHold();
    await sendNotice(hold, 'PAYMENT_RECEIVED', 'RECEIVED');
    expect(await paymentStateOf(hold.code)).toBe('paid');
    expect(await itemOf(hold.code)).toMatchObject({ status: 'confirmed', paymentOutcome: 'received' });
  });

  test('confirmed by the team before any payment: no outcome, so the diagram never claims a payment', async () => {
    const hold = await placeGuestHold();
    const id = (await rowOfCode(hold.code))?.id ?? '';
    expect((await context.request({ method: 'POST', path: `/v1/reservations/${id}/status`, token: ownerToken, body: { status: 'confirmed', note: 'Combinado direto' } })).status).toBe(200);
    expect(await itemOf(hold.code)).toMatchObject({ status: 'confirmed', paymentMethod: 'pix', paymentOutcome: null });
  });
});
