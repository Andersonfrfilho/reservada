// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq, sql } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { reservations, tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';
import type { StaffPaymentView } from '@/modules/payments/reservationCharge.types';

import { buildValidCpf } from './cpfFixture';
import { startFakeAsaas } from './fakeAsaas';
import { connectFakeStripe, startFakeStripe } from './fakeStripe';
import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

setDefaultTimeout(60_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const ASAAS_KEY = '$aact_hmlg_FAKE-sandbox-key-for-routing-0001';
const WEBHOOK_TOKEN = 'routing-webhook-token-for-tests-0001';
const MILLISECONDS_PER_DAY = 86_400_000;
const WEEKDAY_PRICING = { mode: 'weekday', weekdayPrices: [{ weekdays: [0, 1, 2, 3, 4], priceCents: 100_000 }, { weekdays: [5, 6], priceCents: 200_000 }] };

const fakeStripe = startFakeStripe();
const fakeAsaas = startFakeAsaas();
let context: TestContext;
let ownerToken = '';
let tenantId = '';
let packageId = '';
let counter = 0;

type ChargeRow = { provider: string; kind: string; status: string; provider_charge_id: string | null };
const chargesOf = (reservationId: string) => database.execute<ChargeRow>(sql`SELECT provider, kind, status, provider_charge_id FROM payment.charges WHERE reference = ${`reservation:${reservationId}`} ORDER BY created_at`);
const setGateway = async (paymentGateway: 'stripe' | 'asaas') => {
  expect((await context.request({ method: 'PUT', path: '/v1/company/booking-rules', token: ownerToken, body: { isPrepaidBookingEnabled: true, paymentPlan: 'deposit', paymentGateway } })).status).toBe(200);
};

// Hold a stay through the panel path and run the charge now.
async function holdAndCharge(method: 'pix' | 'card' | 'boleto', payerDocument?: string): Promise<string> {
  counter += 1;
  const start = new Date(Date.UTC(2033, 0, 1) + counter * 3 * MILLISECONDS_PER_DAY);
  const placed = await context.application.services.placeHold.holdOrRequest({
    tenantId, channel: 'panel', ip: '127.0.0.1', paymentMethod: method,
    input: {
      kind: 'lodging', packageId, guestName: 'Hóspede Roteamento Fictício', guestPhone: `00979${String(counter).padStart(6, '0')}`, guestEmail: null,
      checkIn: start.toISOString().slice(0, 10), checkOut: new Date(start.getTime() + 2 * MILLISECONDS_PER_DAY).toISOString().slice(0, 10), guests: 2, adults: 2, children: 0, childrenAges: [], notes: '',
    },
  });
  expect(placed.isHold).toBe(true);
  await context.application.services.reservationCharges.ensureCharge({ tenantId, reservationId: placed.reservation.id, ...(payerDocument ? { payerDocument } : {}) });
  return placed.reservation.id;
}

beforeAll(async () => {
  const route = (input: string, init?: RequestInit) => (input.includes('asaas.com') ? fakeAsaas.fetch(input, init) : fakeStripe.fetch(input, init));
  context = await createTestContext({ paymentProviderFetch: route as never });
  ownerToken = await context.loginAsOwner();
  tenantId = (await database.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, SLUG)))[0]?.id ?? '';
  packageId = (await new PackagesService(createReservadaCatalogModule(database)).create({
    tenantId, input: { category: 'lodging', name: 'Chalé do roteamento', priceCents: null, priceNote: '', includes: '', capacity: '', notes: '', position: 0, isPaused: false },
  })).id;
  expect((await context.request({ method: 'PUT', path: `/v1/package-rules/${packageId}`, token: ownerToken, body: { details: { pricing: WEEKDAY_PRICING }, resourceIds: [], holdsCheckoutDay: false } })).status).toBe(204);
  await connectFakeStripe({ request: context.request, ownerToken });
  await setGateway('stripe');
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  fakeStripe.stop();
  fakeAsaas.stop();
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

describe('Pix and boleto go to the gateway the company chose, when it is ready', () => {
  test('default: Pix is charged by Stripe, as always', async () => {
    const reservationId = await holdAndCharge('pix');
    expect((await chargesOf(reservationId)).map((row) => row.provider)).toEqual(['stripe']);
    expect(fakeAsaas.requests).toHaveLength(0);
  });

  test('Asaas chosen but not connected: Stripe still charges (nothing breaks)', async () => {
    await setGateway('asaas');
    const reservationId = await holdAndCharge('pix');
    expect((await chargesOf(reservationId)).map((row) => row.provider)).toEqual(['stripe']);
  });

  test('Asaas chosen, connected, tested and with the webhook token: Pix and card go to Asaas', async () => {
    expect((await context.request({ method: 'PUT', path: '/v1/payments/connection', token: ownerToken, body: { apiKey: ASAAS_KEY, webhookToken: WEBHOOK_TOKEN } })).status).toBe(200);
    expect((await context.request({ method: 'POST', path: '/v1/payments/connection/test', token: ownerToken, body: {} })).status).toBe(200);
    const pix = await holdAndCharge('pix');
    const pixCharges = await chargesOf(pix);
    expect(pixCharges.map((row) => [row.provider, row.kind])).toEqual([['asaas', 'pix']]);
    expect(pixCharges[0]?.provider_charge_id).toMatch(/^pay_/);
    const card = await holdAndCharge('card');
    // Apple Pay / Google Pay stay with Stripe: next to the card on Asaas there is a Stripe wallet charge, shown apart in the guest's view and never in the list of ways to pay.
    expect((await chargesOf(card)).map((row) => [row.provider, row.kind])).toEqual([['asaas', 'payment_link'], ['stripe', 'embedded']]);
    const view = await context.application.services.reservationCharges.guestViewOfHold({ tenantId, reservationId: card });
    expect(view.charges.map((charge) => [charge.provider, charge.kind])).toEqual([['asaas', 'payment_link']]);
    expect(view.wallet).toMatchObject({ provider: 'stripe', kind: 'embedded', amountCents: view.charges[0]?.amountCents });
    expect((await chargesOf(pix)).map((row) => row.provider)).toEqual(['asaas']);
  });

  test('the team sees which gateway holds each charge, with its id and link', async () => {
    const reservationId = await holdAndCharge('pix');
    const view = dataOf<StaffPaymentView>((await context.request({ method: 'GET', path: `/v1/reservations/${reservationId}/payment`, token: ownerToken })).body);
    const reference = view.stripe.references[0];
    expect(reference).toMatchObject({ provider: 'asaas', paymentId: expect.stringMatching(/^pay_/) });
    expect(reference?.dashboardUrl).toContain('https://sandbox.asaas.com/i/');
    expect((await database.select({ id: reservations.id }).from(reservations).where(eq(reservations.id, reservationId))).length).toBe(1);
  });

  test('swapping away from an Asaas boleto deletes it at Asaas: only one open charge per reservation', async () => {
    await setGateway('asaas');
    const reservationId = await holdAndCharge('boleto', buildValidCpf(7100));
    const [boleto] = await chargesOf(reservationId);
    expect(boleto).toMatchObject({ provider: 'asaas', kind: 'boleto', status: 'pending' });
    fakeAsaas.clear();
    expect(await context.application.services.reservationCharges.cancelStayChargesForChange({ tenantId, reservationId })).toBe(1);
    expect(fakeAsaas.deletedIds).toContain(boleto?.provider_charge_id ?? 'missing');
    expect((await chargesOf(reservationId))[0]?.status).toBe('failed');
  });

  test('back to Stripe: new Pix charges leave Asaas again', async () => {
    await setGateway('stripe');
    const reservationId = await holdAndCharge('pix');
    expect((await chargesOf(reservationId)).map((row) => row.provider)).toEqual(['stripe']);
  });
});
