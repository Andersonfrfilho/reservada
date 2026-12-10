// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq, sql } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { auditEvents, cancellationRequests, reservations, tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';

import { waitForMail } from './mailSupport';
import { buildValidCpf } from './cpfFixture';
import { connectFakeStripe, startFakeStripe } from './fakeStripe';
import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, signUpGuest, type TestContext } from './testApplication';

setDefaultTimeout(60_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const WEEKDAY_PRICING = { mode: 'weekday', weekdayPrices: [{ weekdays: [0, 1, 2, 3, 4], priceCents: 100_000 }, { weekdays: [5, 6], priceCents: 200_000 }] };
const MILLISECONDS_PER_DAY = 86_400_000;

const fakeStripe = startFakeStripe();
let context: TestContext;
let ownerToken = '';
let tenantId = '';
let packageId = '';
let counter = 0;

const jobsOf = (reservationId: string) => context.application.reservationJobs.queue.listByReference({ type: 'reservation', id: reservationId });
const rowOf = async (code: string) => (await database.select().from(reservations).where(eq(reservations.code, code)))[0];

function siteHold(cookie: string) {
  counter += 1;
  const start = new Date(Date.UTC(2033, 0, 1) + counter * 3 * MILLISECONDS_PER_DAY);
  return context.request({
    method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: `cancel-site-${counter}`, headers: { cookie },
    body: {
      kind: 'lodging', packageId, guestName: 'Hospede Pago', guestPhone: `00978${String(counter).padStart(6, '0')}`, guestEmail: `pago${counter}@example.invalid`,
      checkIn: start.toISOString().slice(0, 10), checkOut: new Date(start.getTime() + 2 * MILLISECONDS_PER_DAY).toISOString().slice(0, 10),
      guests: 2, notes: '', guestCpf: buildValidCpf(900 + counter), acceptsPrivacy: true, paymentMethod: 'pix',
    },
  });
}

beforeAll(async () => {
  context = await createTestContext({ paymentProviderFetch: fakeStripe.fetch });
  ownerToken = await context.loginAsOwner();
  tenantId = (await database.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, SLUG)))[0]?.id ?? '';
  packageId = (await new PackagesService(createReservadaCatalogModule(database)).create({
    tenantId, input: { category: 'lodging', name: 'Chalé do cancelamento pago', priceCents: null, priceNote: '', includes: '', capacity: '', notes: '', position: 0, isPaused: false },
  })).id;
  expect((await context.request({ method: 'PUT', path: `/v1/package-rules/${packageId}`, token: ownerToken, body: { details: { pricing: WEEKDAY_PRICING }, resourceIds: [], holdsCheckoutDay: false } })).status).toBe(204);
  expect((await context.request({ method: 'PUT', path: '/v1/company/booking-rules', token: ownerToken, body: { isPrepaidBookingEnabled: true, paymentPlan: 'deposit' } })).status).toBe(200);
  await connectFakeStripe({ request: context.request, ownerToken });
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  fakeStripe.stop();
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);


type Options = { canCancel: boolean; reason: string | null; paidCents: number; suggestion: { percent: number; refundCents: number }; deadlineDays: number; block: { isBlocked: boolean; cancelledThisYear: number } };

// A paid, confirmed reservation: the hold of the site with its charge approved and the reservation confirmed, as the webhook leaves it.
async function paidReservation(cookie: string): Promise<{ code: string; id: string }> {
  const created = await siteHold(cookie);
  expect(created.status).toBe(201);
  const code = dataOf<{ code: string }>(created.body).code;
  const id = (await rowOf(code))?.id ?? '';
  await database.execute(sql`UPDATE payment.charges SET status = 'approved' WHERE reference = ${`reservation:${id}`}`);
  await database.update(reservations).set({ status: 'confirmed' }).where(eq(reservations.id, id));
  return { code, id };
}

const optionsPath = (code: string) => `/v1/public/${SLUG}/guests/me/reservations/${code}/cancellation`;
const optionsOf = async (cookie: string, code: string) => {
  const response = await context.request({ method: 'GET', path: optionsPath(code), ip: 'paidcancel-opt', headers: { cookie } });
  expect(response.status).toBe(200);
  return dataOf<{ options: Options; request: { status: string } | null }>(response.body);
};
const ask = (cookie: string, code: string, reason = 'Mudança de planos') => context.request({ method: 'POST', path: optionsPath(code), ip: 'paidcancel-ask', headers: { cookie }, body: { reason } });
const decide = (requestId: string, body: Record<string, unknown>) => context.request({ method: 'POST', path: `/v1/cancellation-requests/${requestId}/decision`, token: ownerToken, body });
const openRequestOf = async (reservationId: string) => (await database.select().from(cancellationRequests).where(eq(cancellationRequests.reservationId, reservationId)))[0];

describe('the guest asks to cancel a paid reservation', () => {
  test('sees the refund the company bands give, asks once, and only the owner of the reservation can see or ask', async () => {
    const cookie = await signUpGuest({ context, slug: SLUG, phone: '(00) 97777-4201', cpf: buildValidCpf(8201), ip: 'paidcancel-a', name: 'Hospede Que Pagou' });
    const stranger = await signUpGuest({ context, slug: SLUG, phone: '(00) 97777-4202', cpf: buildValidCpf(8202), ip: 'paidcancel-b', name: 'Outro Hospede' });
    const { code, id } = await paidReservation(cookie);

    expect((await context.request({ method: 'GET', path: optionsPath(code), ip: 'paidcancel-x', headers: { cookie: stranger } })).status).toBe(404);
    expect((await ask(stranger, code)).status).toBe(404);

    const before = await optionsOf(cookie, code);
    expect(before.options).toMatchObject({ canCancel: true, reason: null, deadlineDays: 7, suggestion: { percent: 100 } });
    expect(before.options.paidCents).toBeGreaterThan(0);
    expect(before.options.suggestion.refundCents).toBe(before.options.paidCents);

    const first = await ask(cookie, code);
    expect(first.status).toBe(201);
    expect((await rowOf(code))?.status).toBe('confirmed');
    const second = await ask(cookie, code);
    expect(second.status).toBe(409);
    expect((second.body as { error?: { code?: string } }).error?.code).toBe('CANCELLATION_ALREADY_REQUESTED');
    expect((await openRequestOf(id))?.suggestedRefundCents).toBe(before.options.paidCents);
    expect((await optionsOf(cookie, code)).request?.status).toBe('requested');
    expect((await database.select().from(auditEvents).where(eq(auditEvents.targetId, id))).some((event) => event.action === 'reservation.cancellation_requested')).toBe(true);
  });

  test('past the deadline the request is refused with the last day, and an unpaid or unconfirmed reservation cannot be asked for', async () => {
    const cookie = await signUpGuest({ context, slug: SLUG, phone: '(00) 97777-4203', cpf: buildValidCpf(8203), ip: 'paidcancel-c', name: 'Hospede Em Cima' });
    const { code, id } = await paidReservation(cookie);
    const soon = new Date(Date.now() + 3 * MILLISECONDS_PER_DAY).toISOString().slice(0, 10);
    await database.update(reservations).set({ checkIn: soon, checkOut: new Date(Date.now() + 5 * MILLISECONDS_PER_DAY).toISOString().slice(0, 10) }).where(eq(reservations.id, id));
    expect((await optionsOf(cookie, code)).options).toMatchObject({ canCancel: false, reason: 'window_closed' });
    const refused = await ask(cookie, code);
    expect(refused.status).toBe(409);
    expect((refused.body as { error?: { code?: string } }).error?.code).toBe('CANCELLATION_WINDOW_CLOSED');
    expect(await openRequestOf(id)).toBeUndefined();

    const unpaid = await siteHold(cookie);
    const unpaidCode = dataOf<{ code: string }>(unpaid.body).code;
    expect((await optionsOf(cookie, unpaidCode)).options).toMatchObject({ canCancel: false, reason: 'not_confirmed' });
    expect((await ask(cookie, unpaidCode)).status).toBe(400);
  });

  test('the team approves: the reservation is cancelled and the refund is proposed by the rule; declining changes nothing; a different amount needs a reason', async () => {
    const cookie = await signUpGuest({ context, slug: SLUG, phone: '(00) 97777-4204', cpf: buildValidCpf(8204), ip: 'paidcancel-d', name: 'Hospede Aprovado' });
    const approved = await paidReservation(cookie);
    const declined = await paidReservation(cookie);
    expect((await ask(cookie, approved.code)).status).toBe(201);
    expect((await ask(cookie, declined.code)).status).toBe(201);
    const approvedRequest = await openRequestOf(approved.id);
    const declinedRequest = await openRequestOf(declined.id);

    expect((await decide(declinedRequest?.id ?? '', { decision: 'decline', note: '' })).status).toBe(400);
    expect((await decide(declinedRequest?.id ?? '', { decision: 'decline', note: 'Fora da política combinada' })).status).toBe(200);
    expect((await rowOf(declined.code))?.status).toBe('confirmed');
    expect((await openRequestOf(declined.id))?.status).toBe('declined');

    expect((await decide(approvedRequest?.id ?? '', { decision: 'approve', approvedRefundCents: 1, note: '' })).status).toBe(400);
    const done = await decide(approvedRequest?.id ?? '', { decision: 'approve', note: '' });
    expect(done.status).toBe(200);
    expect((await rowOf(approved.code))?.status).toBe('cancelled');
    const refunds = await database.execute(sql`SELECT r.amount_cents, r.status FROM payment.charge_refunds r JOIN payment.charges c ON c.id = r.charge_id WHERE c.reference = ${`reservation:${approved.id}`}`);
    expect(refunds).toHaveLength(1);
    expect(Number((refunds[0] as { amount_cents: number }).amount_cents)).toBe(approvedRequest?.suggestedRefundCents ?? -1);
    expect((await decide(approvedRequest?.id ?? '', { decision: 'decline', note: 'Tarde demais' })).status).toBe(400);
    // The cancellation e-mail tells the guest how much goes back.
    const mail = await waitForMail((captured) => captured.html.includes(approved.code) && captured.html.includes('será feita pela mesma forma de pagamento'));
    expect(mail.html).toContain('A devolução de R$');
  });

  test('two approved cancellations in the year block new bookings, a quote and the panel still work, and the team can release', async () => {
    const cookie = await signUpGuest({ context, slug: SLUG, phone: '(00) 97777-4205', cpf: buildValidCpf(8205), ip: 'paidcancel-e', name: 'Hospede Bloqueado' });
    for (let index = 0; index < 2; index += 1) {
      const { code, id } = await paidReservation(cookie);
      expect((await ask(cookie, code)).status).toBe(201);
      expect((await decide((await openRequestOf(id))?.id ?? '', { decision: 'approve', note: '' })).status).toBe(200);
    }
    const blocked = await siteHold(cookie);
    expect(blocked.status).toBe(403);
    expect((blocked.body as { error?: { code?: string } }).error?.code).toBe('GUEST_BOOKING_BLOCKED');
    const accountId = (await database.execute(sql`SELECT id FROM guest_accounts WHERE phone LIKE '%977774205%' OR phone LIKE '%97777-4205%' OR phone LIKE '%977774205' LIMIT 1`))[0] as { id: string } | undefined;
    const guestId = accountId?.id ?? (await database.execute(sql`SELECT id FROM guest_accounts WHERE name = 'Hospede Bloqueado' LIMIT 1`))[0]?.['id'] as string;

    expect((await context.request({ method: 'POST', path: '/v1/cancellation-requests/release-block', token: ownerToken, body: { guestAccountId: guestId } })).status).toBe(200);
    expect((await siteHold(cookie)).status).toBe(201);
    expect((await database.select().from(auditEvents).where(eq(auditEvents.targetId, guestId))).some((event) => event.action === 'guest_account.cancel_block_released')).toBe(true);
  });

  test('a limit of 0 never blocks and the deadline is the company setting', async () => {
    expect((await context.request({ method: 'PUT', path: '/v1/company/booking-rules', token: ownerToken, body: { isPrepaidBookingEnabled: true, paymentPlan: 'deposit', guestCancelLimitPerYear: 0, guestCancelMinDaysBeforeCheckIn: 3000 } })).status).toBe(400);
    expect((await context.request({ method: 'PUT', path: '/v1/company/booking-rules', token: ownerToken, body: { isPrepaidBookingEnabled: true, paymentPlan: 'deposit', guestCancelLimitPerYear: 0, guestCancelMinDaysBeforeCheckIn: 30 } })).status).toBe(200);
    const cookie = await signUpGuest({ context, slug: SLUG, phone: '(00) 97777-4206', cpf: buildValidCpf(8206), ip: 'paidcancel-f', name: 'Hospede Sem Limite' });
    for (let index = 0; index < 3; index += 1) {
      const { code, id } = await paidReservation(cookie);
      expect((await optionsOf(cookie, code)).options.deadlineDays).toBe(30);
      expect((await ask(cookie, code)).status).toBe(201);
      expect((await decide((await openRequestOf(id))?.id ?? '', { decision: 'approve', note: '' })).status).toBe(200);
    }
    expect((await siteHold(cookie)).status).toBe(201);
  });
});
