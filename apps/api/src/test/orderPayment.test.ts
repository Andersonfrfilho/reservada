// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq, sql } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { advanceOrders, contacts, reservations, tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';
import type { OrderPaymentView } from '@/modules/payments/orderPayment.service';

import { buildValidCpf } from './cpfFixture';
import { connectFakeStripe, startFakeStripe } from './fakeStripe';
import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, signUpGuest, type TestContext } from './testApplication';

setDefaultTimeout(60_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const WEEKDAY_PRICING = { mode: 'weekday', weekdayPrices: [{ weekdays: [0, 1, 2, 3, 4, 5, 6], priceCents: 100_000 }] };
const MILLISECONDS_PER_DAY = 86_400_000;
const GUEST_PHONE = '00955000077';
const OTHER_PHONE = '00955000078';
const ORDER_TOTAL_CENTS = 11_800;

const fakeStripe = startFakeStripe();
let context: TestContext;
let ownerToken = '';
let tenantId = '';
let packageId = '';
let guestCookie = '';
let otherCookie = '';
let counter = 0;

const runWorker = () => context.application.reservationJobs.worker.runOnce();
const orderRow = async (code: string) => (await database.select().from(advanceOrders).where(eq(advanceOrders.code, code)))[0];
const chargesOf = (orderId: string) => database.execute<{ provider: string; kind: string; status: string; amount_cents: number; provider_charge_id: string | null }>(sql`SELECT provider, kind, status, amount_cents, provider_charge_id FROM payment.charges WHERE reference = ${`order:${orderId}`} ORDER BY created_at`);
const path = (code: string, suffix = '') => `/v1/public/${SLUG}/guests/me/orders/${code}/payment${suffix}`;
const call = (params: { readonly code: string; readonly suffix?: string; readonly method: 'GET' | 'POST'; readonly body?: unknown; readonly cookie?: string }) => {
  counter += 1;
  return context.request({ method: params.method, path: path(params.code, params.suffix), ip: `order-pay-${counter}`, headers: { cookie: params.cookie ?? guestCookie }, ...(params.body === undefined ? {} : { body: params.body }) });
};

// A stay of the guest with an order hanging from it, made straight in the tables (the order flow itself has its own tests).
async function placeOrder(params: { readonly phone: string; readonly cookie: string }): Promise<{ code: string; id: string }> {
  counter += 1;
  const start = new Date(Date.UTC(2035, 0, 1) + counter * 3 * MILLISECONDS_PER_DAY);
  const response = await context.request({
    method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: `order-stay-${counter}`, headers: { cookie: params.cookie },
    body: {
      kind: 'lodging', packageId, guestName: 'Hóspede Pedido Fictício', guestPhone: params.phone, guestEmail: 'pedido@example.invalid',
      checkIn: start.toISOString().slice(0, 10), checkOut: new Date(start.getTime() + 2 * MILLISECONDS_PER_DAY).toISOString().slice(0, 10),
      guests: 2, notes: '', guestCpf: buildValidCpf(params.phone === GUEST_PHONE ? 960 : 961), acceptsPrivacy: true, paymentMethod: 'pix',
    },
  });
  expect(response.status).toBe(201);
  const reservation = (await database.select().from(reservations).where(eq(reservations.code, dataOf<{ code: string }>(response.body).code)))[0];
  const [contact] = await database.insert(contacts).values({ tenantId, phone: params.phone, name: 'Hóspede Pedido Fictício' }).onConflictDoUpdate({ target: [contacts.tenantId, contacts.phone], set: { name: 'Hóspede Pedido Fictício' } }).returning();
  const [order] = await database.insert(advanceOrders).values({
    tenantId, code: `PED${String(counter).padStart(4, '0')}`, contactId: contact?.id ?? '', customerName: 'Hóspede Pedido Fictício', scheduledFor: start.toISOString().slice(0, 10), scheduledTime: '12:00',
    people: 2, channel: 'site', reservationId: reservation?.id ?? '', totalCents: ORDER_TOTAL_CENTS,
  }).returning();
  return { code: order?.code ?? '', id: order?.id ?? '' };
}

async function sendNotice(params: { readonly intentId: string; readonly change: 'paid' | 'refunded' }): Promise<void> {
  if (params.change === 'paid') fakeStripe.pay(params.intentId);
  else fakeStripe.refund(params.intentId);
  counter += 1;
  const event = fakeStripe.signedEvent({ id: `evt_order_${counter}_${Date.now()}`, type: params.change === 'paid' ? 'payment_intent.succeeded' : 'charge.refunded', intentId: params.intentId });
  const response = await context.request({ method: 'POST', path: `/v1/webhooks/payments/stripe/${tenantId}`, ip: 'stripe-order', rawBody: event.rawBody, headers: { 'stripe-signature': event.signature, 'content-type': 'application/json' } });
  expect(response.status).toBe(200);
  await runWorker();
}

beforeAll(async () => {
  context = await createTestContext({ paymentProviderFetch: fakeStripe.fetch });
  ownerToken = await context.loginAsOwner();
  tenantId = (await database.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, SLUG)))[0]?.id ?? '';
  packageId = (await new PackagesService(createReservadaCatalogModule(database)).create({
    tenantId, input: { category: 'lodging', name: 'Chalé do pedido', priceCents: null, priceNote: '', includes: '', capacity: '', notes: '', position: 0, isPaused: false },
  })).id;
  expect((await context.request({ method: 'PUT', path: `/v1/package-rules/${packageId}`, token: ownerToken, body: { details: { pricing: WEEKDAY_PRICING }, resourceIds: [], holdsCheckoutDay: false } })).status).toBe(204);
  expect((await context.request({ method: 'PUT', path: '/v1/company/booking-rules', token: ownerToken, body: { isPrepaidBookingEnabled: true, paymentPlan: 'deposit' } })).status).toBe(200);
  await connectFakeStripe({ request: context.request, ownerToken });
  guestCookie = await signUpGuest({ context, slug: SLUG, phone: GUEST_PHONE, cpf: buildValidCpf(960), ip: 'order-pay-signup', name: 'Hóspede Pedido Fictício' });
  otherCookie = await signUpGuest({ context, slug: SLUG, phone: OTHER_PHONE, cpf: buildValidCpf(961), ip: 'order-pay-signup-2', name: 'Outro Hóspede Fictício' });
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  fakeStripe.stop();
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

describe('paying a dish order online', () => {
  test('an order is paid at the restaurant until the guest chooses otherwise: no charge exists', async () => {
    const order = await placeOrder({ phone: GUEST_PHONE, cookie: guestCookie });
    const view = dataOf<OrderPaymentView>((await call({ code: order.code, method: 'GET' })).body);
    expect(view).toMatchObject({ mode: 'on_site', status: 'on_site', payment: null, totalCents: ORDER_TOTAL_CENTS, isOnlineAvailable: true });
    expect(await chargesOf(order.id)).toHaveLength(0);
  });

  test('Pix: the charge is the total minus the Pix discount, the order waits for payment, then the notice marks it paid', async () => {
    const order = await placeOrder({ phone: GUEST_PHONE, cookie: guestCookie });
    const response = await call({ code: order.code, suffix: '', method: 'POST', body: { method: 'pix' } });
    expect(response.status).toBe(200);
    const view = dataOf<OrderPaymentView>(response.body);
    const charges = await chargesOf(order.id);
    expect(charges).toHaveLength(1);
    expect(charges[0]).toMatchObject({ provider: 'stripe', kind: 'pix', status: 'pending' });
    expect(view.status).toBe('awaiting_payment');
    expect(view.payment?.state).toBe('ready');
    expect(view.payment?.charges[0]?.amountCents).toBe(ORDER_TOTAL_CENTS - view.pixDiscountCents);
    expect(view.pixDiscountCents).toBeGreaterThan(0);
    expect(view.payment?.charges[0]?.pixDiscountCents).toBe(view.pixDiscountCents);
    expect((await orderRow(order.code))?.paidAt).toBeNull();
    // Asking again with the same way is the same charge, not a second one.
    await call({ code: order.code, method: 'POST', body: { method: 'pix' } });
    expect(await chargesOf(order.id)).toHaveLength(1);

    await sendNotice({ intentId: charges[0]?.provider_charge_id ?? '', change: 'paid' });
    const paid = dataOf<OrderPaymentView>((await call({ code: order.code, method: 'GET' })).body);
    expect(paid.status).toBe('paid');
    expect((await orderRow(order.code))?.paidAt).not.toBeNull();
    // Paid: the way can no longer change.
    expect((await call({ code: order.code, method: 'POST', body: { method: 'card' } })).status).toBe(409);
    expect((await call({ code: order.code, suffix: '/on-site', method: 'POST' })).status).toBe(409);
  });

  test('the reservation is not touched by the order charge (it never settles a hold)', async () => {
    const order = await placeOrder({ phone: GUEST_PHONE, cookie: guestCookie });
    const [before] = await database.select({ status: reservations.status }).from(reservations).where(eq(reservations.id, (await orderRow(order.code))?.reservationId ?? ''));
    await call({ code: order.code, method: 'POST', body: { method: 'pix' } });
    const charge = (await chargesOf(order.id))[0];
    await sendNotice({ intentId: charge?.provider_charge_id ?? '', change: 'paid' });
    const [after] = await database.select({ status: reservations.status }).from(reservations).where(eq(reservations.id, (await orderRow(order.code))?.reservationId ?? ''));
    expect(after?.status).toBe(before?.status ?? '');
  });

  test('card: full total, no Pix discount in the charge, the Pix offer is shown beside it', async () => {
    const order = await placeOrder({ phone: GUEST_PHONE, cookie: guestCookie });
    const view = dataOf<OrderPaymentView>((await call({ code: order.code, method: 'POST', body: { method: 'card' } })).body);
    expect(view.payment?.charges[0]).toMatchObject({ kind: 'embedded', amountCents: ORDER_TOTAL_CENTS, pixDiscountCents: 0 });
    expect(view.payment?.charges[0]?.pixOffer?.discountCents).toBe(view.pixDiscountCents);
  });

  test('changing the way takes the old charge off the gateway and makes a new one; paying at the restaurant takes the open one back', async () => {
    const order = await placeOrder({ phone: GUEST_PHONE, cookie: guestCookie });
    await call({ code: order.code, method: 'POST', body: { method: 'pix' } });
    await call({ code: order.code, method: 'POST', body: { method: 'card' } });
    expect((await chargesOf(order.id)).map((row) => `${row.kind}:${row.status}`)).toEqual(['pix:failed', 'embedded:pending']);
    const view = dataOf<OrderPaymentView>((await call({ code: order.code, suffix: '/on-site', method: 'POST' })).body);
    expect(view).toMatchObject({ mode: 'on_site', status: 'on_site', payment: null });
    expect((await chargesOf(order.id)).every((row) => row.status !== 'pending')).toBe(true);
    expect(await orderRow(order.code)).toMatchObject({ paymentMode: 'on_site', paymentMethod: null });
  });

  test('a cancelled order loses its open charge and can no longer be paid', async () => {
    const order = await placeOrder({ phone: GUEST_PHONE, cookie: guestCookie });
    await call({ code: order.code, method: 'POST', body: { method: 'pix' } });
    expect((await context.request({ method: 'POST', path: `/v1/orders/${order.id}/status`, token: ownerToken, body: { status: 'cancelled' } })).status).toBe(200);
    expect((await chargesOf(order.id)).every((row) => row.status !== 'pending')).toBe(true);
    expect((await call({ code: order.code, method: 'POST', body: { method: 'pix' } })).status).toBe(400);
  });

  test('a refund after payment makes the order unpaid again', async () => {
    const order = await placeOrder({ phone: GUEST_PHONE, cookie: guestCookie });
    await call({ code: order.code, method: 'POST', body: { method: 'pix' } });
    const intentId = (await chargesOf(order.id))[0]?.provider_charge_id ?? '';
    await sendNotice({ intentId, change: 'paid' });
    await sendNotice({ intentId, change: 'refunded' });
    expect((await orderRow(order.code))?.paidAt).toBeNull();
  });

  test('another guest never reaches the order: 404 on every route', async () => {
    const order = await placeOrder({ phone: GUEST_PHONE, cookie: guestCookie });
    expect((await call({ code: order.code, method: 'GET', cookie: otherCookie })).status).toBe(404);
    expect((await call({ code: order.code, method: 'POST', body: { method: 'pix' }, cookie: otherCookie })).status).toBe(404);
    expect((await call({ code: order.code, suffix: '/on-site', method: 'POST', cookie: otherCookie })).status).toBe(404);
    expect(await chargesOf(order.id)).toHaveLength(0);
  });

  test('the guest list says where each order stands', async () => {
    const order = await placeOrder({ phone: GUEST_PHONE, cookie: guestCookie });
    await call({ code: order.code, method: 'POST', body: { method: 'pix' } });
    const list = dataOf<{ code: string; payment: { mode: string; status: string; method: string | null } }[]>((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/guests/me/orders`, headers: { cookie: guestCookie } })).body);
    expect(list.find((item) => item.code === order.code)?.payment).toMatchObject({ mode: 'online', status: 'awaiting_payment', method: 'pix' });
  });

  test('the company switch (Empresa > Reservas) turns the online payment of orders off and on', async () => {
    const order = await placeOrder({ phone: GUEST_PHONE, cookie: guestCookie });
    const put = (isOrderPaymentEnabled: boolean) => context.request({ method: 'PUT', path: '/v1/company/switches', token: ownerToken, body: { isWelcomeSurpriseEnabled: true, isSiteRequestWhatsAppEnabled: true, isUndecidedPackageAllowed: true, isOrderPaymentEnabled } });
    expect(dataOf<{ isOrderPaymentEnabled: boolean }>((await context.request({ method: 'GET', path: '/v1/company/switches', token: ownerToken })).body).isOrderPaymentEnabled).toBe(true);
    expect((await put(false)).status).toBe(200);
    expect(dataOf<OrderPaymentView>((await call({ code: order.code, method: 'GET' })).body).isOnlineAvailable).toBe(false);
    expect((await call({ code: order.code, method: 'POST', body: { method: 'pix' } })).status).toBe(400);
    expect(await chargesOf(order.id)).toHaveLength(0);
    expect((await put(true)).status).toBe(200);
    expect((await call({ code: order.code, method: 'POST', body: { method: 'pix' } })).status).toBe(200);
  });
});
