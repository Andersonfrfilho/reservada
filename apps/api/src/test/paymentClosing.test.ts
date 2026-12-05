// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq, sql } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { auditEvents, reservations, tenants } from '@/infra/database/schema';
import type { PaymentClosing } from '@/modules/payments/paymentClosing.service';

import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

setDefaultTimeout(60_000);

// A closed past month nobody else writes to: every row below is placed there by hand, so the figures are exact.
const FROM = '2021-03-01';
const TO = '2021-03-31';
// Noon in São Paulo, so the local day is the one written.
const at = (day: string) => new Date(`${day}T15:00:00Z`);

let context: TestContext;
let ownerToken = '';
let tenantId = '';
let counter = 0;

type Sale = {
  readonly day: string; readonly status?: string; readonly packageName?: string | null; readonly listPriceCents?: number | null; readonly estimatedPriceCents?: number | null;
  readonly offerName?: string | null; readonly offerDiscountCents?: number | null; readonly couponCode?: string | null; readonly couponDiscountCents?: number | null;
  readonly couponDiscountPercent?: number | null; readonly discountedPriceCents?: number | null; readonly paymentTotalCents?: number | null;
};

async function sale(params: Sale): Promise<string> {
  counter += 1;
  const [row] = await database.insert(reservations).values({
    tenantId, code: `FC-${String(counter).padStart(5, '0')}`, channel: 'site', kind: 'lodging', guestName: 'Hóspede Fechamento Fictício', guestPhone: `0095500${String(counter).padStart(4, '0')}`,
    checkIn: '2021-04-10', checkOut: '2021-04-12', guests: 2, adults: 2, status: params.status ?? 'confirmed', packageName: params.packageName ?? null,
    listPriceCents: params.listPriceCents ?? null, estimatedPriceCents: params.estimatedPriceCents ?? params.listPriceCents ?? null, offerName: params.offerName ?? null, offerCampaignId: params.offerName ? crypto.randomUUID() : null,
    offerDiscountCents: params.offerDiscountCents ?? null, couponCode: params.couponCode ?? null, couponDiscountCents: params.couponDiscountCents ?? null,
    couponDiscountPercent: params.couponDiscountPercent ?? null, discountedPriceCents: params.discountedPriceCents ?? null, paymentTotalCents: params.paymentTotalCents ?? null,
    ...(params.paymentTotalCents ? { depositCents: params.paymentTotalCents, balanceCents: 0, paymentMethod: 'pix' } : {}),
    createdAt: at(params.day), updatedAt: at(params.day),
  }).returning({ id: reservations.id });
  return row?.id ?? '';
}

async function charge(params: { readonly reservationId: string; readonly day: string; readonly amountCents: number; readonly purpose?: string; readonly kind?: string;
  readonly manualMethod?: string; readonly status?: string; readonly refundedCents?: number }): Promise<string> {
  counter += 1;
  // The payment module's tables are written by hand here (sql, not the module's typed schema, whose insert types do not reach the app).
  const rows = await database.execute<{ id: string }>(sql`INSERT INTO payment.charges
    (tenant_key, reference, purpose, kind, manual_method, amount_cents, currency, refunded_cents, status, provider, idempotency_key, created_at, updated_at)
    VALUES (${tenantId}, ${`reservation:${params.reservationId}`}, ${params.purpose ?? 'full'}, ${params.kind ?? 'pix'}, ${params.manualMethod ?? null}, ${params.amountCents}, 'BRL',
      ${params.refundedCents ?? 0}, ${params.status ?? 'approved'}, 'asaas', ${`closing-test-${counter}`}, ${at(params.day).toISOString()}, ${at(params.day).toISOString()}) RETURNING id`);
  return rows[0]?.id ?? '';
}

async function refund(params: { readonly chargeId: string; readonly day: string; readonly amountCents: number }): Promise<void> {
  counter += 1;
  await database.execute(sql`INSERT INTO payment.charge_refunds (charge_id, tenant_key, amount_cents, reason, status, proposed_by, idempotency_key, created_at, updated_at)
    VALUES (${params.chargeId}, ${tenantId}, ${params.amountCents}, 'Teste do fechamento', 'sent', 'teste', ${`closing-refund-${counter}`}, ${at(params.day).toISOString()}, ${at(params.day).toISOString()})`);
}

const closingOf = async (groupBy: string) => {
  const response = await context.request({ method: 'GET', path: `/v1/payments/closing?from=${FROM}&to=${TO}&groupBy=${groupBy}`, token: ownerToken });
  expect(response.status).toBe(200);
  return dataOf<PaymentClosing>(response.body);
};

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
  tenantId = (await database.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, environment.DEFAULT_TENANT_SLUG)))[0]?.id ?? '';

  // Paid hold with an offer and a coupon: 1.000 list, 100 offer, 90 coupon, 810 charged by Pix.
  const withBoth = await sale({ day: '2021-03-02', packageName: 'Chalé', listPriceCents: 100_000, offerName: 'Semana fraca', offerDiscountCents: 10_000, couponCode: 'veinha10', couponDiscountCents: 9_000, paymentTotalCents: 81_000 });
  await charge({ reservationId: withBoth, day: '2021-03-02', amountCents: 81_000 });
  // Same coupon in another case, paid by card, then partly refunded (100 back).
  const withCoupon = await sale({ day: '2021-03-03', packageName: 'Chalé', listPriceCents: 50_000, couponCode: 'VEINHA10', couponDiscountCents: 5_000, paymentTotalCents: 45_000 });
  const cardCharge = await charge({ reservationId: withCoupon, day: '2021-03-03', amountCents: 45_000, kind: 'payment_link', refundedCents: 10_000 });
  await refund({ chargeId: cardCharge, day: '2021-03-03', amountCents: 10_000 });
  // No discount, paid at the desk in cash, in the second week.
  const plain = await sale({ day: '2021-03-10', packageName: 'Casa', listPriceCents: 30_000, paymentTotalCents: 30_000 });
  await charge({ reservationId: plain, day: '2021-03-10', amountCents: 30_000, kind: 'manual', manualMethod: 'cash' });
  // An older request (production flow): estimate 200, coupon 10% → 180, no payment row.
  await sale({ day: '2021-03-10', packageName: 'Casa', estimatedPriceCents: 20_000, couponCode: 'LANCAMENTO', couponDiscountPercent: 10, discountedPriceCents: 18_000 });
  // Not sales: an expired hold and a request with no price.
  await sale({ day: '2021-03-11', status: 'expired', packageName: 'Casa', listPriceCents: 40_000, paymentTotalCents: 40_000 });
  await sale({ day: '2021-03-11', packageName: 'Casa' });
  // Security deposit received (500), 200 returned and 300 retained.
  const depositCharge = await charge({ reservationId: plain, day: '2021-03-12', amountCents: 50_000, purpose: 'security_deposit', refundedCents: 20_000 });
  await refund({ chargeId: depositCharge, day: '2021-03-12', amountCents: 20_000 });
  await database.insert(auditEvents).values({ tenantId, actorKind: 'staff', action: 'reservation.refund_step', targetKind: 'reservation', targetId: plain,
    metadata: { origin: 'panel', chargeId: depositCharge, step: 'retained', retainedCents: 30_000, reason: 'Toalha danificada' }, createdAt: at('2021-03-12') });
  // Out of the period: never counted.
  const outside = await sale({ day: '2021-04-02', listPriceCents: 99_000, couponCode: 'VEINHA10', couponDiscountCents: 9_900, paymentTotalCents: 89_100 });
  await charge({ reservationId: outside, day: '2021-04-02', amountCents: 89_100 });
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

describe('the closing report', () => {
  test('sales at full price, the discounts of offers and coupons, the net, and what came in by method', async () => {
    const closing = await closingOf('day');
    expect(closing.sales).toEqual({ count: 4, withCouponCount: 3, grossCents: 200_000, offerDiscountCents: 10_000, couponDiscountCents: 16_000, netCents: 174_000 });
    expect(closing.received.totalCents).toBe(81_000 + 35_000 + 30_000);
    expect(closing.received.byMethod).toEqual([
      { method: 'pix', amountCents: 81_000, count: 1 },
      { method: 'payment_link', amountCents: 35_000, count: 1 },
      { method: 'cash', amountCents: 30_000, count: 1 },
    ]);
    expect(closing.refunds).toEqual({ stayCents: 10_000, stayCount: 1, chargebackCount: 0 });
    expect(closing.lost).toEqual({ count: 1, netCents: 40_000 });
    expect(closing.securityDeposits).toMatchObject({ receivedCents: 50_000, refundedCents: 20_000, retainedCents: 30_000 });
  });

  test('each coupon and offer with its uses and cost, and each package', async () => {
    const closing = await closingOf('day');
    expect(closing.coupons).toEqual([
      { code: 'VEINHA10', count: 2, grossCents: 150_000, discountCents: 14_000, netCents: 126_000 },
      { code: 'LANCAMENTO', count: 1, grossCents: 20_000, discountCents: 2_000, netCents: 18_000 },
    ]);
    expect(closing.offers).toEqual([{ name: 'Semana fraca', count: 1, discountCents: 10_000 }]);
    expect(closing.packages).toEqual([
      { packageName: 'Chalé', count: 2, withCouponCount: 2, grossCents: 150_000, offerDiscountCents: 10_000, couponDiscountCents: 14_000, netCents: 126_000, receivedCents: 116_000 },
      { packageName: 'Casa', count: 2, withCouponCount: 1, grossCents: 50_000, offerDiscountCents: 0, couponDiscountCents: 2_000, netCents: 48_000, receivedCents: 30_000 },
    ]);
  });

  test('grouped by day, week (from Monday) and month', async () => {
    const byDay = await closingOf('day');
    expect(byDay.rows.map((row) => [row.bucket, row.count, row.netCents, row.receivedCents, row.refundedCents])).toEqual([
      ['2021-03-02', 1, 81_000, 81_000, 0],
      ['2021-03-03', 1, 45_000, 35_000, 10_000],
      ['2021-03-10', 2, 48_000, 30_000, 0],
    ]);
    const byWeek = await closingOf('week');
    expect(byWeek.rows.map((row) => [row.bucket, row.count, row.netCents])).toEqual([['2021-03-01', 2, 126_000], ['2021-03-08', 2, 48_000]]);
    const byMonth = await closingOf('month');
    expect(byMonth.rows.map((row) => [row.bucket, row.grossCents, row.couponDiscountCents, row.receivedCents])).toEqual([['2021-03-01', 200_000, 16_000, 146_000]]);
  });

  test('exports one sheet for the accountant and records the export', async () => {
    const exportOf = async (format: string) => {
      const response = await context.application.router.handle(new Request(`http://localhost/v1/payments/closing/export?from=${FROM}&to=${TO}&groupBy=month&format=${format}`, {
        headers: { authorization: `Bearer ${ownerToken}` },
      }), '127.0.0.1');
      if (!response) throw new Error('no export route');
      return response;
    };
    const csv = await exportOf('csv');
    expect(csv.status).toBe(200);
    expect(csv.headers.get('content-disposition')).toContain(`fechamento-${FROM}-a-${TO}.csv`);
    const text = await csv.text();
    expect(text).toContain('Seção;Item;Quantidade;Venda bruta');
    expect(text).toContain('Cupom;VEINHA10;2;1500,00;;140,00;1260,00');
    expect(text).toContain('Recebido por forma;Pix;1;;;;;810,00');
    expect((await exportOf('xlsx')).status).toBe(200);
    const exported = await database.select({ metadata: auditEvents.metadata }).from(auditEvents).where(eq(auditEvents.action, 'list.exported'));
    expect(exported.filter((row) => row.metadata.area === 'closing')).toHaveLength(2);
  });

  test('only the owner reads it, and the period is checked', async () => {
    expect((await context.request({ method: 'GET', path: `/v1/payments/closing?from=${FROM}&to=${TO}` })).status).toBe(401);
    expect((await context.request({ method: 'GET', path: `/v1/payments/closing?from=${TO}&to=${FROM}`, token: ownerToken })).status).toBe(400);
    expect((await context.request({ method: 'GET', path: `/v1/payments/closing?from=${FROM}&to=${TO}&groupBy=year`, token: ownerToken })).status).toBe(400);
  });
});
