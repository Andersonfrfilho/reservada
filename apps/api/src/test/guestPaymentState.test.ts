// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq, sql } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { reservations, tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';

import { buildValidCpf } from './cpfFixture';
import { connectFakeStripe, startFakeStripe } from './fakeStripe';
import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, signUpGuest, type TestContext } from './testApplication';

setDefaultTimeout(60_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const WEEKDAY_PRICING = { mode: 'weekday', weekdayPrices: [{ weekdays: [0, 1, 2, 3, 4], priceCents: 100_000 }, { weekdays: [5, 6], priceCents: 200_000 }] };
const MILLISECONDS_PER_DAY = 86_400_000;
const GUEST_PHONE = '00955000001';

type GuestListItem = { code: string; status: string; paymentMethod: string | null; holdExpiresAt: string | null; paymentOutcome: string | null };
type GuestHold = { code: string; paymentId: string; depositCents: number };

const fakeStripe = startFakeStripe();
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
  const charge = (await database.execute<{ provider_charge_id: string }>(sql`SELECT provider_charge_id FROM payment.charges WHERE reference = ${`reservation:${reservationId}`}`))[0];
  return { code: body.code, paymentId: charge?.provider_charge_id ?? '', depositCents: body.hold.depositCents };
}

// The account changes first (paid or refunded), then Stripe sends the signed notice.
async function sendNotice(hold: GuestHold, change: 'paid' | 'refunded'): Promise<void> {
  if (change === 'paid') fakeStripe.pay(hold.paymentId);
  else fakeStripe.refund(hold.paymentId);
  counter += 1;
  const event = fakeStripe.signedEvent({ id: `evt_guest_${counter}_${Date.now()}`, type: change === 'paid' ? 'payment_intent.succeeded' : 'charge.refunded', intentId: hold.paymentId });
  const response = await context.request({
    method: 'POST', path: `/v1/webhooks/payments/stripe/${tenantId}`, ip: 'stripe-guest-state', rawBody: event.rawBody, headers: { 'stripe-signature': event.signature, 'content-type': 'application/json' },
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
  context = await createTestContext({ paymentProviderFetch: fakeStripe.fetch });
  ownerToken = await context.loginAsOwner();
  tenantId = (await database.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, SLUG)))[0]?.id ?? '';
  packageId = (await new PackagesService(createReservadaCatalogModule(database)).create({
    tenantId, input: { category: 'lodging', name: 'Chalé do estado', priceCents: null, priceNote: '', includes: '', capacity: '', notes: '', position: 0, isPaused: false },
  })).id;
  expect((await context.request({ method: 'PUT', path: `/v1/package-rules/${packageId}`, token: ownerToken, body: { details: { pricing: WEEKDAY_PRICING }, resourceIds: [], holdsCheckoutDay: false } })).status).toBe(204);
  expect((await context.request({ method: 'PUT', path: '/v1/company/booking-rules', token: ownerToken, body: { isPrepaidBookingEnabled: true, paymentPlan: 'deposit' } })).status).toBe(200);
  await connectFakeStripe({ request: context.request, ownerToken });
  guestCookie = await signUpGuest({ context, slug: SLUG, phone: GUEST_PHONE, cpf: buildValidCpf(950), ip: 'guest-state-signup', name: 'Hóspede Estado Fictício' });
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  fakeStripe.stop();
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

  test('paid: paid on the route, received on the list (Stripe has no "approved, not cleared" step)', async () => {
    const hold = await placeGuestHold();
    await sendNotice(hold, 'paid');
    expect(await paymentStateOf(hold.code)).toBe('paid');
    expect(await itemOf(hold.code)).toMatchObject({ status: 'confirmed', paymentOutcome: 'received' });
  });

  test('refunded after it was paid: nothing left to pay on the route, the list says issue', async () => {
    const hold = await placeGuestHold();
    await sendNotice(hold, 'paid');
    await sendNotice(hold, 'refunded');
    expect(await paymentStateOf(hold.code)).toBe('none');
    expect(await itemOf(hold.code)).toMatchObject({ paymentOutcome: 'issue' });
  });

  test('confirmed by the team before any payment: no outcome, so the diagram never claims a payment', async () => {
    const hold = await placeGuestHold();
    const id = (await rowOfCode(hold.code))?.id ?? '';
    expect((await context.request({ method: 'POST', path: `/v1/reservations/${id}/status`, token: ownerToken, body: { status: 'confirmed', note: 'Combinado direto' } })).status).toBe(200);
    expect(await itemOf(hold.code)).toMatchObject({ status: 'confirmed', paymentMethod: 'pix', paymentOutcome: null });
  });
});
