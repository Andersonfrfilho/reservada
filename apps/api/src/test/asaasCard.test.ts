// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq, sql } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { reservations, tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';
import { createAsaasPaymentProvider } from '@adatechnology/asaas-payment-provider';
import { withInstallmentRefunds } from '@/modules/payments/asaasInstallmentRefund';
import { AsaasPaymentVerifier } from '@/modules/payments/asaasPaymentVerifier';
import { buildPaymentStatusToken } from '@/modules/payments/paymentStatusToken';
import type { GuestPaymentView } from '@/modules/payments/reservationCharge.types';

import { startFakeAsaas } from './fakeAsaas';
import { connectFakeStripe, startFakeStripe } from './fakeStripe';
import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

setDefaultTimeout(60_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const ASAAS_KEY = '$aact_hmlg_FAKE-sandbox-key-for-card-0001';
const WEBHOOK_TOKEN = 'card-webhook-token-for-tests-0001';
const MILLISECONDS_PER_DAY = 86_400_000;
// R$ 1.000 a night on weekdays, R$ 2.000 on the weekend: any two nights come to at least R$ 2.000.
const WEEKDAY_PRICING = { mode: 'weekday', weekdayPrices: [{ weekdays: [0, 1, 2, 3, 4, 5, 6], priceCents: 100_000 }] };
const CARD = { holderName: 'Hóspede Cartão Fictício', number: '5162306219378829', expiryMonth: '12', expiryYear: '2039', cvv: '318' };
const HOLDER = { document: '39053344705', postalCode: '01310100', addressNumber: '100', email: 'cartao@example.test' };

const fakeStripe = startFakeStripe();
const fakeAsaas = startFakeAsaas();
let context: TestContext;
let ownerToken = '';
let tenantId = '';
let packageId = '';
let counter = 0;

const setRules = async (extra: Record<string, unknown> = {}) => {
  expect((await context.request({ method: 'PUT', path: '/v1/company/booking-rules', token: ownerToken, body: { isPrepaidBookingEnabled: true, paymentPlan: 'full', paymentGateway: 'asaas', ...extra } })).status).toBe(200);
};

// A hold with a card charge (R$ 2.000 for two nights), plus the status token the site gets right after the hold.
async function holdWithCard(): Promise<{ id: string; code: string; token: string }> {
  counter += 1;
  const start = new Date(Date.UTC(2034, 0, 1) + counter * 3 * MILLISECONDS_PER_DAY);
  const placed = await context.application.services.placeHold.holdOrRequest({
    tenantId, channel: 'panel', ip: '127.0.0.1', paymentMethod: 'card',
    input: {
      kind: 'lodging', packageId, guestName: 'Hóspede Cartão Fictício', guestPhone: `00978${String(counter).padStart(6, '0')}`, guestEmail: 'cartao@example.test',
      checkIn: start.toISOString().slice(0, 10), checkOut: new Date(start.getTime() + 2 * MILLISECONDS_PER_DAY).toISOString().slice(0, 10), guests: 2, adults: 2, children: 0, childrenAges: [], notes: '',
    },
  });
  expect(placed.isHold).toBe(true);
  await context.application.services.reservationCharges.ensureCharge({ tenantId, reservationId: placed.reservation.id });
  return { id: placed.reservation.id, code: placed.reservation.code, token: buildPaymentStatusToken({ secret: environment.JWT_SECRET, reservationId: placed.reservation.id }) };
}

const payCard = (hold: { code: string; token: string }, body: Record<string, unknown>, ip: string) =>
  context.request({ method: 'POST', path: `/v1/public/${SLUG}/reservation-requests/${hold.code}/payment/asaas-card`, ip, body: { token: hold.token, card: CARD, ...HOLDER, ...body } });

beforeAll(async () => {
  const route = (input: string, init?: RequestInit) => (input.includes('asaas.com') ? fakeAsaas.fetch(input, init) : fakeStripe.fetch(input, init));
  context = await createTestContext({ paymentProviderFetch: route as never });
  ownerToken = await context.loginAsOwner();
  tenantId = (await database.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, SLUG)))[0]?.id ?? '';
  packageId = (await new PackagesService(createReservadaCatalogModule(database)).create({
    tenantId, input: { category: 'lodging', name: 'Chalé do cartão', priceCents: null, priceNote: '', includes: '', capacity: '', notes: '', position: 0, isPaused: false },
  })).id;
  expect((await context.request({ method: 'PUT', path: `/v1/package-rules/${packageId}`, token: ownerToken, body: { details: { pricing: WEEKDAY_PRICING }, resourceIds: [], holdsCheckoutDay: false } })).status).toBe(204);
  await connectFakeStripe({ request: context.request, ownerToken });
  expect((await context.request({ method: 'PUT', path: '/v1/payments/connection', token: ownerToken, body: { apiKey: ASAAS_KEY, webhookToken: WEBHOOK_TOKEN } })).status).toBe(200);
  expect((await context.request({ method: 'POST', path: '/v1/payments/connection/test', token: ownerToken, body: {} })).status).toBe(200);
  await setRules();
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  fakeStripe.stop();
  fakeAsaas.stop();
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

describe('card through Asaas, with installments', () => {
  test('the guest sees the installment options of the company (up to 6x of R$ 100 minimum by default)', async () => {
    const hold = await holdWithCard();
    const view = dataOf<GuestPaymentView>((await context.request({ method: 'GET', path: `/v1/reservations/${hold.id}/payment`, token: ownerToken })).body);
    expect(view.state).toBeDefined();
    const guest = await context.application.services.reservationCharges.guestViewOfHold({ tenantId, reservationId: hold.id });
    const charge = guest.charges[0];
    expect(charge).toMatchObject({ kind: 'payment_link', provider: 'asaas' });
    expect(charge?.installmentOptions?.map((option) => option.count)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(charge?.installmentOptions?.[2]?.installmentCents).toBe(Math.ceil((charge?.amountCents ?? 0) / 3));
  });

  test('a card in 3x is charged once in 3 installments and the count is recorded', async () => {
    const hold = await holdWithCard();
    const response = await payCard(hold, { installments: 3 }, 'card-3x');
    expect(response.status).toBe(200);
    expect(dataOf<{ outcome: string; installments: number }>(response.body)).toMatchObject({ outcome: 'approved', installments: 3 });
    const sent = fakeAsaas.requests.filter((request) => request.method === 'POST' && request.path === '/payments').at(-1);
    expect(sent?.body).toMatchObject({ installmentCount: 3, billingType: 'CREDIT_CARD' });
    expect(sent?.body?.['totalValue']).toBe(2000);
    const [row] = await database.select({ installments: reservations.paymentInstallments }).from(reservations).where(eq(reservations.id, hold.id));
    expect(row?.installments).toBe(3);
  });

  test('without installments the card is one payment', async () => {
    const hold = await holdWithCard();
    expect((await payCard(hold, {}, 'card-1x')).status).toBe(200);
    const sent = fakeAsaas.requests.filter((request) => request.method === 'POST' && request.path === '/payments').at(-1);
    expect(sent?.body?.['installmentCount']).toBeUndefined();
    expect(sent?.body?.['value']).toBe(2000);
  });

  test('a count above the company limit is refused (the browser is never trusted)', async () => {
    const hold = await holdWithCard();
    const response = await payCard(hold, { installments: 7 }, 'card-7x');
    expect(response.status).toBe(400);
  });

  test('the company limit changes the options: 1x only, and 6x with R$ 100 installments', async () => {
    await setRules({ cardMaxInstallments: 1 });
    const single = await holdWithCard();
    expect((await context.application.services.reservationCharges.guestViewOfHold({ tenantId, reservationId: single.id })).charges[0]?.installmentOptions?.map((option) => option.count)).toEqual([1]);
    expect((await payCard(single, { installments: 2 }, 'card-limit')).status).toBe(400);
    await setRules({ cardMaxInstallments: 12, cardMinInstallmentCents: 30_000 });
    const many = await holdWithCard();
    expect((await context.application.services.reservationCharges.guestViewOfHold({ tenantId, reservationId: many.id })).charges[0]?.installmentOptions?.map((option) => option.count)).toEqual([1, 2, 3, 4, 5, 6]);
    await setRules();
  });

  test('the card never reaches the logs or the audit trail', async () => {
    const hold = await holdWithCard();
    expect((await payCard(hold, { installments: 2 }, 'card-audit')).status).toBe(200);
    const trail = await database.execute<{ metadata: unknown }>(sql`SELECT metadata FROM audit_events WHERE target_id = ${hold.id}`);
    const text = JSON.stringify(trail);
    expect(text).not.toContain(CARD.number);
    expect(text).not.toContain(CARD.cvv);
    expect(text).toContain('"installments":2');
  });
});

describe('the account is believed only for the whole purchase', () => {
  test('one installment of a 3x card is worth the whole purchase, not just its own value', async () => {
    const hold = await holdWithCard();
    expect((await payCard(hold, { installments: 3 }, 'card-verify')).status).toBe(200);
    const created = fakeAsaas.requests.filter((request) => request.method === 'POST' && request.path === '/payments').length;
    const paymentId = `pay_fake_${created}`;
    const [row] = await database.execute<{ id: string; tenant_key: string; reference: string; amount_cents: number; provider_charge_id: string | null }>(
      sql`SELECT id, tenant_key, reference, amount_cents, provider_charge_id FROM payment.charges WHERE reference = ${`reservation:${hold.id}`}`);
    expect(row).toBeDefined();
    const charge = { id: row?.id, tenantKey: row?.tenant_key, reference: row?.reference, amountCents: row?.amount_cents, providerChargeId: row?.provider_charge_id } as never;
    const verifier = new AsaasPaymentVerifier({ database, connection: context.application.services.paymentConnection });
    // The fake made the payment with its own installment (R$ 666,67) and the whole purchase at /installments: the verifier must read the purchase.
    expect((await verifier.verify(charge, { paymentId })).isConfirmed).toBe(true);
    // A payment of R$ 666,67 alone, without an installment to vouch for it, is below the charge.
    fakeAsaas.markPaid(paymentId, 'CONFIRMED', 666.67);
    expect((await verifier.verify(charge, { paymentId })).isConfirmed).toBe(true);
  });
});

describe('refunding a card purchase split in installments', () => {
  const providerOf = async () => {
    const config = await context.application.services.paymentConnection.loadProviderConfig(tenantId);
    expect(config).toBeDefined();
    return withInstallmentRefunds(createAsaasPaymentProvider(config!), config!);
  };

  test('a 3x purchase is refunded as a whole at the installment, once per key', async () => {
    const hold = await holdWithCard();
    expect((await payCard(hold, { installments: 3 }, 'card-refund-3x')).status).toBe(200);
    const paymentId = `pay_fake_${fakeAsaas.requests.filter((request) => request.method === 'POST' && request.path === '/payments').length}`;
    const provider = await providerOf();
    const first = await provider.refundCharge!({ paymentId, idempotencyKey: 'refund-test-3x-1' });
    expect(first.status).toBe('approved');
    const posts = () => fakeAsaas.requests.filter((request) => request.method === 'POST' && request.path.endsWith('/refund'));
    expect(posts().at(-1)?.path).toMatch(/^\/installments\/ins_fake_\d+\/refund$/);
    const count = posts().length;
    // The same key again (a retry after a lost answer) finds the refund and sends nothing.
    const again = await provider.refundCharge!({ paymentId, idempotencyKey: 'refund-test-3x-1' });
    expect(again.id).toBe(first.id);
    expect(posts()).toHaveLength(count);
  });

  test('a card in one payment keeps the SDK refund path', async () => {
    const hold = await holdWithCard();
    expect((await payCard(hold, {}, 'card-refund-1x')).status).toBe(200);
    const paymentId = `pay_fake_${fakeAsaas.requests.filter((request) => request.method === 'POST' && request.path === '/payments').length}`;
    await (await providerOf()).refundCharge!({ paymentId, idempotencyKey: 'refund-test-1x-1' });
    expect(fakeAsaas.requests.filter((request) => request.method === 'POST' && request.path.endsWith('/refund')).at(-1)?.path).toBe(`/payments/${paymentId}/refund`);
  });
});
