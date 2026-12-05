// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { and, eq, sql } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { auditEvents, guestAccounts, reservations, tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';
import type { PaymentSummary } from '@/modules/payments/paymentSummary.service';
import type { StaffPaymentView } from '@/modules/payments/reservationCharge.types';
import { createPaymentRefundedSender } from '@/modules/whatsapp/guestRefundWhatsApp';
import { BUSINESS_TIME_ZONE, readLocalClock } from '@/shared/time/dates';

import { buildValidCpf } from './cpfFixture';
import { waitForMail } from './mailSupport';
import { startFakeAsaas } from './fakeAsaas';
import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, signUpGuest, type TestContext } from './testApplication';

setDefaultTimeout(60_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const API_KEY = '$aact_hmlg_FAKE-sandbox-key-for-dashboard-tests-01';
const WEBHOOK_TOKEN = 'webhook-token-for-dashboard-tests-0123456789abcdef';
const PRICING = { mode: 'weekday', weekdayPrices: [{ weekdays: [0, 1, 2, 3, 4, 5, 6], priceCents: 100_000 }] };
const MILLISECONDS_PER_DAY = 86_400_000;

const fakeAsaas = startFakeAsaas();
let context: TestContext;
let ownerToken = '';
let tenantId = '';
let packageId = '';
let counter = 0;
let dayCursor = 0;

const today = (): string => readLocalClock({ now: new Date(), timezone: BUSINESS_TIME_ZONE }).date;
const idOfCode = async (code: string) => (await database.select({ id: reservations.id }).from(reservations).where(eq(reservations.code, code)))[0]?.id ?? '';

function nextDates(): { checkIn: string; checkOut: string } {
  dayCursor += 1;
  const start = new Date(Date.UTC(2034, 0, 1) + dayCursor * 3 * MILLISECONDS_PER_DAY);
  return { checkIn: start.toISOString().slice(0, 10), checkOut: new Date(start.getTime() + 2 * MILLISECONDS_PER_DAY).toISOString().slice(0, 10) };
}

async function siteHold(): Promise<string> {
  counter += 1;
  const response = await context.request({
    method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: `dashboard-site-${counter}`,
    body: {
      kind: 'lodging', packageId, guestName: 'Hóspede Painel Fictício', guestPhone: `00944${String(counter).padStart(6, '0')}`, guestEmail: `painel${counter}@example.invalid`, ...nextDates(),
      guests: 2, notes: '', guestCpf: buildValidCpf(1200 + counter), acceptsPrivacy: true, paymentMethod: 'pix',
    },
  });
  expect(response.status).toBe(201);
  return idOfCode(dataOf<{ code: string }>(response.body).code);
}

const summaryOf = async () => dataOf<PaymentSummary>((await context.request({ method: 'GET', path: `/v1/payments/summary?from=${today()}&to=${today()}`, token: ownerToken })).body);

beforeAll(async () => {
  context = await createTestContext({ paymentProviderFetch: fakeAsaas.fetch });
  ownerToken = await context.loginAsOwner();
  tenantId = (await database.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, SLUG)))[0]?.id ?? '';
  packageId = (await new PackagesService(createReservadaCatalogModule(database)).create({
    tenantId, input: { category: 'lodging', name: 'Chalé do painel', priceCents: null, priceNote: '', includes: '', capacity: '', notes: '', position: 0, isPaused: false },
  })).id;
  expect((await context.request({ method: 'PUT', path: `/v1/package-rules/${packageId}`, token: ownerToken, body: { details: { pricing: PRICING }, resourceIds: [], holdsCheckoutDay: false } })).status).toBe(204);
  expect((await context.request({ method: 'PUT', path: '/v1/company/booking-rules', token: ownerToken, body: { isPrepaidBookingEnabled: true, paymentPlan: 'deposit' } })).status).toBe(200);
  expect((await context.request({ method: 'PUT', path: '/v1/payments/connection', token: ownerToken, body: { apiKey: API_KEY, webhookToken: WEBHOOK_TOKEN } })).status).toBe(200);
  expect(dataOf<{ lastTestStatus: string }>((await context.request({ method: 'POST', path: '/v1/payments/connection/test', token: ownerToken })).body).lastTestStatus).toBe('valid');
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await fakeAsaas.stop();
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

describe('the owner dashboard', () => {
  test('received by method (the deposit apart, refunds netted), still to receive, deposits held and the conversion of the pre-reservations', async () => {
    const before = await summaryOf();
    const paid = await siteHold();
    const waiting = await siteHold();
    await database.execute(sql`UPDATE payment.charges SET status = 'approved', updated_at = now() WHERE reference = ${`reservation:${paid}`}`);
    await database.update(reservations).set({ status: 'confirmed', holdExpiresAt: null }).where(eq(reservations.id, paid));
    const after = await summaryOf();
    const pixOf = (summary: PaymentSummary) => summary.received.byMethod.find((entry) => entry.method === 'pix')?.amountCents ?? 0;
    const paidAmount = (await database.execute<{ amount_cents: number }>(sql`SELECT amount_cents FROM payment.charges WHERE reference = ${`reservation:${paid}`}`))[0]?.amount_cents ?? 0;
    const waitingAmount = (await database.execute<{ amount_cents: number }>(sql`SELECT amount_cents FROM payment.charges WHERE reference = ${`reservation:${waiting}`}`))[0]?.amount_cents ?? 0;
    expect(pixOf(after) - pixOf(before)).toBe(paidAmount);
    expect(after.receivable.pendingCents - before.receivable.pendingCents).toBe(waitingAmount);
    expect(after.conversion.holds - before.conversion.holds).toBe(2);
    expect(after.conversion.confirmed - before.conversion.confirmed).toBe(1);
    expect(after.conversion.rate).not.toBeNull();
    expect(after.receivable.balanceToChargeCount - before.receivable.balanceToChargeCount).toBe(1);
    await database.execute(sql`UPDATE payment.charges SET refunded_cents = 10000 WHERE reference = ${`reservation:${paid}`}`);
    expect(pixOf(await summaryOf()) - pixOf(before)).toBe(paidAmount - 10_000);
  });

  test('only the owner sees it, and the period is validated', async () => {
    expect((await context.request({ method: 'GET', path: `/v1/payments/summary?from=${today()}&to=${today()}` })).status).toBe(401);
    expect((await context.request({ method: 'GET', path: '/v1/payments/summary?from=2030-02-01&to=2030-01-01', token: ownerToken })).status).toBe(400);
    expect((await context.request({ method: 'GET', path: '/v1/payments/summary?from=2028-01-01&to=2030-01-01', token: ownerToken })).status).toBe(400);
  });
});

describe('making a charge again (§18)', () => {
  test('a refused charge creation can be made again by the team, audited; a charge that exists cannot', async () => {
    fakeAsaas.setMode('rejects');
    const reservationId = await siteHold();
    const job = (await context.application.reservationJobs.queue.listByReference({ type: 'reservation', id: reservationId })).find((candidate) => candidate.kind === 'create_charge');
    await context.application.reservationJobs.queue.reschedule({ idempotencyKey: job?.idempotencyKey ?? '', runAt: new Date() });
    await context.application.reservationJobs.worker.runOnce();
    const path = `/v1/reservations/${reservationId}/payment`;
    expect(dataOf<StaffPaymentView>((await context.request({ method: 'GET', path, token: ownerToken })).body).state).toBe('charge_failed');
    fakeAsaas.setMode('ok');
    const retried = await context.request({ method: 'POST', path: `${path}/retry`, token: ownerToken });
    expect(retried.status).toBe(200);
    expect(dataOf<StaffPaymentView>(retried.body).state).toBe('ready');
    expect((await context.request({ method: 'POST', path: `${path}/retry`, token: ownerToken })).status).toBe(400);
    const audit = await database.select().from(auditEvents).where(and(eq(auditEvents.targetId, reservationId), eq(auditEvents.action, 'reservation.charge_retried')));
    expect(audit).toHaveLength(1);
  });
});

describe('payment notices by page (the SDK screen)', () => {
  test('server pages with total, the plain reason and never the stored error text; filtered by status', async () => {
    const response = await context.request({ method: 'GET', path: '/v1/payments/webhook-notices?page=1&pageSize=5', token: ownerToken });
    expect(response.status).toBe(200);
    const body = response.body as { data: { lastError: unknown; reason: string }[]; pagination: { total: number; page: number; pageSize: number } };
    expect(body.pagination).toMatchObject({ page: 1, pageSize: 5 });
    for (const notice of body.data) {
      expect(notice.lastError).toBeNull();
      expect(notice.reason.length).toBeGreaterThan(0);
    }
    const failed = await context.request({ method: 'GET', path: '/v1/payments/webhook-notices?statuses=failed', token: ownerToken });
    expect(failed.status).toBe(200);
    expect((await context.request({ method: 'GET', path: '/v1/payments/webhook-notices?statuses=nope', token: ownerToken })).status).toBe(400);
  });
});

describe('the boleto the hold could not issue (T3.9)', () => {
  test('the guest types the CPF in the guest area and the boleto is made with it, never stored; only the owner of a boleto reservation', async () => {
    counter += 1;
    const placed = await context.application.services.placeHold.holdOrRequest({
      tenantId, channel: 'panel', ip: '127.0.0.1', paymentMethod: 'boleto',
      input: { kind: 'lodging', packageId, guestName: 'Hóspede Boleto Fictício', guestPhone: `00945${String(counter).padStart(6, '0')}`, guestEmail: null, ...nextDates(), guests: 2, adults: 2, children: 0, childrenAges: [], notes: '' },
    });
    const ownerCpf = buildValidCpf(1500 + counter);
    const cookie = await signUpGuest({ context, slug: SLUG, phone: `+55 21 9${String(counter).padStart(8, '0')}`, cpf: ownerCpf, ip: `boleto-guest-${counter}` });
    const stranger = await signUpGuest({ context, slug: SLUG, phone: `+55 21 8${String(counter).padStart(8, '0')}`, cpf: buildValidCpf(1600 + counter), ip: `boleto-stranger-${counter}` });
    const [account] = await database.select({ id: guestAccounts.id }).from(guestAccounts).where(eq(guestAccounts.cpfLastDigits, ownerCpf.slice(-3))).orderBy(sql`created_at DESC`).limit(1);
    await database.update(reservations).set({ guestAccountId: account?.id ?? null }).where(eq(reservations.id, placed.reservation.id));
    const path = `/v1/public/${SLUG}/guests/me/reservations/${placed.reservation.code}/payment/boleto`;
    expect((await context.request({ method: 'POST', path, headers: { cookie: stranger }, body: { cpf: ownerCpf } })).status).toBe(404);
    expect((await context.request({ method: 'POST', path, headers: { cookie }, body: { cpf: '111.111.111-11' } })).status).toBe(400);
    fakeAsaas.clear();
    const issued = await context.request({ method: 'POST', path, ip: 'boleto-issue', headers: { cookie }, body: { cpf: ownerCpf } });
    expect(issued.status).toBe(200);
    expect(dataOf<{ charges: { kind: string }[] }>(issued.body).charges[0]?.kind).toBe('boleto');
    expect(String(fakeAsaas.lastBodyOf('/customers')?.['cpfCnpj'])).toBe(ownerCpf.replace(/\D/g, ''));
    const stored = JSON.stringify(await database.select().from(reservations).where(eq(reservations.id, placed.reservation.id)));
    expect(stored).not.toContain(ownerCpf.replace(/\D/g, ''));
  });
});

describe('the refund notice by WhatsApp (official number)', () => {
  test('inside the 24-hour window the company text goes out; outside it nothing (the e-mail covers it)', async () => {
    counter += 1;
    const placed = await context.application.services.placeHold.holdOrRequest({
      tenantId, channel: 'panel', ip: '127.0.0.1', paymentMethod: 'pix',
      input: { kind: 'lodging', packageId, guestName: 'Hóspede Estorno Fictício', guestPhone: `+55 31 9${String(counter).padStart(8, '0')}`, guestEmail: null, ...nextDates(), guests: 2, adults: 2, children: 0, childrenAges: [], notes: '' },
    });
    const sent: string[] = [];
    const senderWith = (isWindowOpen: boolean) => createPaymentRefundedSender({
      database, isDeliveryEnabled: true,
      conversationsService: { windowStateForPhone: async () => ({ isWindowOpen }) as never, sendSystemText: async ({ body }) => { sent.push(body); return undefined as never; } },
      botTexts: { renderBotText: async ({ key, variables }) => `${key} ${String(variables?.['reservationCode'])}` },
    });
    await senderWith(false)({ tenantId, reservationId: placed.reservation.id, templateName: 'aviso_estorno_pagamento' });
    expect(sent).toHaveLength(0);
    await senderWith(true)({ tenantId, reservationId: placed.reservation.id, templateName: 'aviso_estorno_pagamento' });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain(placed.reservation.code);
    expect(sent[0]).not.toContain('{{');
  });
});

describe('resend and export of charges (the SDK buttons)', () => {
  test('an open charge goes to the guest again by e-mail, audited; a paid one cannot; the export brings the filtered rows or only the page', async () => {
    counter += 1;
    const placed = await context.application.services.placeHold.holdOrRequest({
      tenantId, channel: 'panel', ip: '127.0.0.1', paymentMethod: 'pix',
      input: { kind: 'lodging', packageId, guestName: 'Hóspede Reenvio Fictício', guestPhone: `00946${String(counter).padStart(6, '0')}`, guestEmail: `reenvio${counter}@example.invalid`, ...nextDates(), guests: 2, adults: 2, children: 0, childrenAges: [], notes: '' },
    });
    const [charge] = await database.execute<{ id: string }>(sql`SELECT id FROM payment.charges WHERE reference = ${`reservation:${placed.reservation.id}`}`);
    const resend = () => context.request({ method: 'POST', path: `/v1/payments/charges/${charge?.id}/resend`, token: ownerToken });
    expect((await resend()).status).toBe(204);
    const mail = await waitForMail((candidate) => candidate.subject.includes(placed.reservation.code) && candidate.subject.includes('a pagar'));
    expect(mail.html).toContain('o sinal');
    expect(mail.html).not.toContain('{{');
    const audit = await database.select().from(auditEvents).where(and(eq(auditEvents.targetId, placed.reservation.id), eq(auditEvents.action, 'reservation.charge_resent')));
    expect(audit).toHaveLength(1);
    await database.execute(sql`UPDATE payment.charges SET status = 'approved' WHERE id = ${charge?.id}`);
    expect((await resend()).status).toBe(400);
    const exported = await context.application.router.handle(new Request(`http://localhost/v1/exports/charges?format=csv&scope=all&ids=${charge?.id}`, { headers: { authorization: `Bearer ${ownerToken}` } }), '127.0.0.1');
    expect(exported?.status).toBe(200);
    const csv = await exported?.text() ?? '';
    expect(csv).toContain('Finalidade');
    expect(csv.trim().split('\n')).toHaveLength(2);
    expect(csv).not.toContain('@example.invalid');
  });
});
