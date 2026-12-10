// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq, sql } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { auditEvents, reservations, tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';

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
      kind: 'lodging', packageId, guestName: 'Hospede Cancelamento', guestPhone: `00979${String(counter).padStart(6, '0')}`, guestEmail: `cancelamento${counter}@example.invalid`,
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
    tenantId, input: { category: 'lodging', name: 'Chalé do cancelamento', priceCents: null, priceNote: '', includes: '', capacity: '', notes: '', position: 0, isPaused: false },
  })).id;
  expect((await context.request({ method: 'PUT', path: `/v1/package-rules/${packageId}`, token: ownerToken, body: { details: { pricing: WEEKDAY_PRICING }, resourceIds: [], holdsCheckoutDay: false } })).status).toBe(204);
  expect((await context.request({ method: 'PUT', path: '/v1/company/booking-rules', token: ownerToken, body: { isPrepaidBookingEnabled: true, paymentPlan: 'deposit' } })).status).toBe(200);
  await connectFakeStripe({ request: context.request, ownerToken });
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  fakeStripe.stop();
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

describe('the guest cancels a reservation that has no money on it', () => {
  test('closes it, takes back the timers and the open charge, audits it as the guest, and a second call changes nothing', async () => {
    const cookie = await signUpGuest({ context, slug: SLUG, phone: '(00) 97777-4101', cpf: buildValidCpf(8101), ip: 'cancel-a', name: 'Hospede Que Cancela' });
    const stranger = await signUpGuest({ context, slug: SLUG, phone: '(00) 97777-4102', cpf: buildValidCpf(8102), ip: 'cancel-b', name: 'Outro Hospede' });
    const created = await siteHold(cookie);
    expect(created.status).toBe(201);
    const code = dataOf<{ code: string }>(created.body).code;
    const reservationId = (await rowOf(code))?.id ?? '';
    const cancelPath = `/v1/public/${SLUG}/guests/me/reservations/${code}/cancel`;
    const call = (token: string) => context.request({ method: 'POST', path: cancelPath, ip: 'cancel-1', headers: { cookie: token }, body: {} });

    expect((await call(stranger)).status).toBe(404);
    expect((await rowOf(code))?.status).toBe('awaiting_payment');

    const first = await call(cookie);
    expect(first.status).toBe(200);
    expect(dataOf<{ status: string }>(first.body).status).toBe('cancelled');
    expect((await rowOf(code))?.status).toBe('cancelled');
    expect((await jobsOf(reservationId)).filter((job) => job.kind === 'expire_hold' && job.status === 'pending')).toHaveLength(0);
    expect((await jobsOf(reservationId)).some((job) => job.kind === 'cancel_charge')).toBe(true);

    const audit = await database.select().from(auditEvents).where(eq(auditEvents.targetId, reservationId));
    expect(audit.some((event) => (event.metadata as { reason?: string; origin?: string } | null)?.reason === 'guest_cancelled_unpaid' && (event.metadata as { origin?: string }).origin === 'guest')).toBe(true);

    const again = await call(cookie);
    expect(again.status).toBe(200);
    expect(dataOf<{ status: string }>(again.body).status).toBe('cancelled');
    expect((await database.select().from(auditEvents).where(eq(auditEvents.targetId, reservationId))).length).toBe(audit.length);
  });

  test('money on the reservation refuses it with 409 and keeps the reservation as it was', async () => {
    const cookie = await signUpGuest({ context, slug: SLUG, phone: '(00) 97777-4103', cpf: buildValidCpf(8103), ip: 'cancel-c', name: 'Hospede Que Pagou' });
    const created = await siteHold(cookie);
    expect(created.status).toBe(201);
    const code = dataOf<{ code: string }>(created.body).code;
    const reservationId = (await rowOf(code))?.id ?? '';
    await database.execute(sql`UPDATE payment.charges SET status = 'approved' WHERE reference = ${`reservation:${reservationId}`}`);
    const response = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests/me/reservations/${code}/cancel`, ip: 'cancel-2', headers: { cookie }, body: {} });
    expect(response.status).toBe(409);
    expect((await rowOf(code))?.status).toBe('awaiting_payment');
  });
});
