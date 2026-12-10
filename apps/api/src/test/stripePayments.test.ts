// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq, sql } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { companyStripeConnections, reservations, tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';
import type { GuestPaymentView } from '@/modules/payments/reservationCharge.types';
import { maskSecret } from '@/modules/payments/stripeConnection.service';


import { buildValidCpf } from './cpfFixture';
import { FAKE_STRIPE_PIX_DATA, FAKE_STRIPE_PUBLISHABLE_KEY, FAKE_STRIPE_SECRET_KEY, FAKE_STRIPE_WEBHOOK_SECRET, startFakeStripe } from './fakeStripe';
import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

setDefaultTimeout(60_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const PATH = '/v1/payments/stripe-connection';
const MILLISECONDS_PER_DAY = 86_400_000;
const PRICING = { mode: 'weekday', weekdayPrices: [{ weekdays: [0, 1, 2, 3, 4, 5, 6], priceCents: 100_000 }] };

type Summary = { isConfigured: boolean; secretKeyHint?: string; webhookSecretHint?: string | null; environment?: string; publishableKey?: string; hasWebhookSecret?: boolean; lastTestStatus?: string | null; webhookUrl?: string; test?: { status: string } };
type HoldResponse = { code: string; status: string; payment?: GuestPaymentView };

const fakeStripe = startFakeStripe();

let context: TestContext;
let ownerToken = '';
let tenantId = '';
let packageId = '';
let counter = 0;

const idOfCode = async (code: string) => (await database.select({ id: reservations.id }).from(reservations).where(eq(reservations.code, code)))[0]?.id ?? '';
const rowOf = async (reservationId: string) => (await database.select().from(reservations).where(eq(reservations.id, reservationId)))[0];
const chargesOf = (reservationId: string) => database.execute<{ provider: string; kind: string; status: string; provider_charge_id: string | null }>(sql`SELECT provider, kind, status, provider_charge_id FROM payment.charges WHERE reference = ${`reservation:${reservationId}`} ORDER BY created_at`);

function siteHold(method: 'card' | 'pix') {
  counter += 1;
  const start = new Date(Date.UTC(2033, 0, 1) + counter * 3 * MILLISECONDS_PER_DAY);
  return context.request({
    method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: `stripe-site-${counter}`,
    body: {
      kind: 'lodging', packageId, guestName: 'Hóspede Stripe Fictício', guestPhone: `00966${String(counter).padStart(6, '0')}`, guestEmail: `stripe${counter}@example.invalid`,
      checkIn: start.toISOString().slice(0, 10), checkOut: new Date(start.getTime() + 2 * MILLISECONDS_PER_DAY).toISOString().slice(0, 10),
      guests: 2, notes: '', guestCpf: buildValidCpf(700 + counter), acceptsPrivacy: true, paymentMethod: method,
    },
  });
}

async function placeHold(method: 'card' | 'pix'): Promise<{ body: HoldResponse; reservationId: string }> {
  const response = await siteHold(method);
  expect(response.status).toBe(201);
  const body = dataOf<HoldResponse>(response.body);
  return { body, reservationId: await idOfCode(body.code) };
}

function sendWebhook(params: { readonly rawBody: string; readonly signature: string; readonly company?: string }) {
  return context.request({ method: 'POST', path: `/v1/webhooks/payments/stripe/${params.company ?? tenantId}`, rawBody: params.rawBody, headers: { 'stripe-signature': params.signature, 'content-type': 'application/json' }, ip: 'stripe-ip' });
}

const runWorker = () => context.application.reservationJobs.worker.runOnce();

beforeAll(async () => {
  context = await createTestContext({ paymentProviderFetch: fakeStripe.fetch });
  ownerToken = await context.loginAsOwner();
  tenantId = (await database.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, SLUG)))[0]?.id ?? '';
  packageId = (await new PackagesService(createReservadaCatalogModule(database)).create({
    tenantId, input: { category: 'lodging', name: 'Chalé da Stripe', priceCents: null, priceNote: '', includes: '', capacity: '', notes: '', position: 0, isPaused: false },
  })).id;
  expect((await context.request({ method: 'PUT', path: `/v1/package-rules/${packageId}`, token: ownerToken, body: { details: { pricing: PRICING }, resourceIds: [], holdsCheckoutDay: false } })).status).toBe(204);
  expect((await context.request({ method: 'PUT', path: '/v1/company/booking-rules', token: ownerToken, body: { isPrepaidBookingEnabled: true, paymentPlan: 'full', pixDiscountPercent: 0 } })).status).toBe(200);
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  fakeStripe.stop();
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

describe('Stripe connection per company', () => {
  test('refuses keys of another kind or of mixed modes, and never echoes a secret', async () => {
    const wrongSecret = await context.request({ method: 'PUT', path: PATH, token: ownerToken, body: { secretKey: '$aact_hmlg_not-stripe', publishableKey: FAKE_STRIPE_PUBLISHABLE_KEY } });
    expect(wrongSecret.status).toBe(422);
    const mixed = await context.request({ method: 'PUT', path: PATH, token: ownerToken, body: { secretKey: FAKE_STRIPE_SECRET_KEY, publishableKey: 'pk_live_FAKE' } });
    expect(mixed.status).toBe(422);
    const wrongWebhook = await context.request({ method: 'PUT', path: PATH, token: ownerToken, body: { secretKey: FAKE_STRIPE_SECRET_KEY, publishableKey: FAKE_STRIPE_PUBLISHABLE_KEY, webhookSecret: 'not-a-whsec' } });
    expect(wrongWebhook.status).toBe(422);
    expect(await database.select().from(companyStripeConnections)).toHaveLength(0);
  });

  test('shows the webhook address before anything is saved', async () => {
    const empty = await context.request({ method: 'GET', path: PATH, token: ownerToken });
    expect(dataOf<Summary>(empty.body)).toMatchObject({ isConfigured: false, webhookUrl: `${environment.PUBLIC_BASE_URL.replace(/\/$/, '')}/v1/webhooks/payments/stripe/${tenantId}` });
  });

  test('saves sealed, tests with a read, and only then it charges', async () => {
    const saved = await context.request({ method: 'PUT', path: PATH, token: ownerToken, body: { secretKey: FAKE_STRIPE_SECRET_KEY, publishableKey: FAKE_STRIPE_PUBLISHABLE_KEY, webhookSecret: FAKE_STRIPE_WEBHOOK_SECRET } });
    expect(saved.status).toBe(200);
    const summary = dataOf<Summary>(saved.body);
    expect(summary).toMatchObject({ isConfigured: true, environment: 'sandbox', publishableKey: FAKE_STRIPE_PUBLISHABLE_KEY, hasWebhookSecret: true, lastTestStatus: null });
    expect(summary.webhookUrl).toBe(`${environment.PUBLIC_BASE_URL.replace(/\/$/, '')}/v1/webhooks/payments/stripe/${tenantId}`);
    expect(summary.secretKeyHint).toBe('sk_test_••••0001');
    expect(summary.webhookSecretHint).toBe('whsec_••••0001');
    expect(maskSecret('rk_live_abc')).toBe('rk_live_••••');
    expect(maskSecret('rk_test_51AbCdEfGh1234')).toBe('rk_test_••••1234');
    expect(JSON.stringify(saved.body)).not.toContain(FAKE_STRIPE_SECRET_KEY);
    expect(JSON.stringify(saved.body)).not.toContain(FAKE_STRIPE_WEBHOOK_SECRET);
    const [row] = await database.select().from(companyStripeConnections).where(eq(companyStripeConnections.tenantId, tenantId));
    expect(row?.sealedSecretKey).not.toContain(FAKE_STRIPE_SECRET_KEY);
    expect(await context.application.services.stripeConnection.isReady(tenantId)).toBe(false);

    fakeStripe.setRefusingKey(true);
    const refused = await context.request({ method: 'POST', path: `${PATH}/test`, token: ownerToken });
    expect(dataOf<Summary>(refused.body).test?.status).toBe('rejected');
    fakeStripe.setRefusingKey(false);
    const tested = await context.request({ method: 'POST', path: `${PATH}/test`, token: ownerToken });
    expect(dataOf<Summary>(tested.body)).toMatchObject({ lastTestStatus: 'valid', test: { status: 'valid' } });
    expect(fakeStripe.requests.filter((request) => request.path === '/v1/balance').every((request) => request.method === 'GET')).toBe(true);
    expect(await context.application.services.stripeConnection.isReady(tenantId)).toBe(true);
  });
});

describe('a card hold is paid in the page through Stripe', () => {
  test('the guest gets the publishable key and a client secret; the secret is never stored', async () => {
    const { body, reservationId } = await placeHold('card');
    expect(body.status).toBe('awaiting_payment');
    const [charge] = await chargesOf(reservationId);
    expect(charge).toMatchObject({ provider: 'stripe', kind: 'embedded', status: 'pending' });
    const [card] = body.payment?.charges ?? [];
    expect(card?.embedded).toEqual({ provider: 'stripe', publishableKey: FAKE_STRIPE_PUBLISHABLE_KEY, clientSecret: `${charge?.provider_charge_id}_secret_fake` });
    expect(card?.paymentUrl).toBeNull();
    const stored = await database.execute<{ found: number }>(sql`SELECT count(*)::int AS found FROM payment.charges WHERE row_to_json(charges)::text LIKE ${'%_secret_%'}`);
    expect(stored[0]?.found).toBe(0);
  });

  test('a signed notice, confirmed by reading the PaymentIntent, confirms the reservation (Apple Pay)', async () => {
    const { reservationId } = await placeHold('card');
    const intentId = (await chargesOf(reservationId))[0]?.provider_charge_id ?? '';
    fakeStripe.pay(intentId, 'apple_pay');
    const event = fakeStripe.signedEvent({ id: 'evt_fake_paid_1', type: 'payment_intent.succeeded', intentId });
    expect((await sendWebhook(event)).status).toBe(200);
    await runWorker();
    expect((await chargesOf(reservationId))[0]?.status).toBe('approved');
    expect((await rowOf(reservationId))?.status).toBe('confirmed');
  });

  test('a notice signed with another secret is refused and changes nothing', async () => {
    const { reservationId } = await placeHold('card');
    const intentId = (await chargesOf(reservationId))[0]?.provider_charge_id ?? '';
    fakeStripe.pay(intentId);
    const forged = fakeStripe.signedEvent({ id: 'evt_fake_forged', type: 'payment_intent.succeeded', intentId, secret: 'whsec_somebody-else' });
    expect((await sendWebhook(forged)).status).toBe(401);
    await runWorker();
    expect((await chargesOf(reservationId))[0]?.status).toBe('pending');
    expect((await rowOf(reservationId))?.status).toBe('awaiting_payment');
  });

  test('a validly signed "succeeded" that the API does not back moves nothing', async () => {
    const { reservationId } = await placeHold('card');
    const intentId = (await chargesOf(reservationId))[0]?.provider_charge_id ?? '';
    const event = fakeStripe.signedEvent({ id: 'evt_fake_unpaid', type: 'payment_intent.succeeded', intentId });
    expect((await sendWebhook(event)).status).toBe(200);
    await runWorker();
    expect((await chargesOf(reservationId))[0]?.status).toBe('pending');
    expect((await rowOf(reservationId))?.status).toBe('awaiting_payment');
  });

  test('an unknown company or one without the webhook secret answers 404', async () => {
    const event = fakeStripe.signedEvent({ id: 'evt_fake_other', type: 'payment_intent.succeeded', intentId: 'pi_fake_1' });
    expect((await sendWebhook({ ...event, company: '00000000-0000-4000-8000-000000000000' })).status).toBe(404);
    expect((await sendWebhook({ ...event, company: 'not-a-uuid' })).status).toBe(404);
  });
});

describe('Pix through Stripe', () => {
  test('the copy-and-paste code comes from Stripe and the paid notice confirms', async () => {
    const { body, reservationId } = await placeHold('pix');
    const [pix] = body.payment?.charges ?? [];
    expect(pix?.pix?.copyPaste).toBe(FAKE_STRIPE_PIX_DATA);
    expect(pix?.embedded).toBeNull();
    const intentId = (await chargesOf(reservationId))[0]?.provider_charge_id ?? '';
    fakeStripe.pay(intentId);
    expect((await sendWebhook(fakeStripe.signedEvent({ id: 'evt_fake_pix', type: 'payment_intent.succeeded', intentId }))).status).toBe(200);
    await runWorker();
    expect((await rowOf(reservationId))?.status).toBe('confirmed');
  });
});
