// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { and, eq, sql } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { auditEvents, reservations, tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';
import { PlaceHoldService, type PlaceHoldParams } from '@/modules/reservations/placeHold.service';
import { ReservationChangedMeanwhileError, ReservationDatesUnavailableError } from '@/shared/errors/AppError';

import { buildValidCpf } from './cpfFixture';
import { TenantsService } from '@/modules/tenants/tenants.service';

import { buildExtraTenantParams, createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

setDefaultTimeout(60_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const START = new Date('2030-06-15T15:00:00Z');
const DAY_MILLISECONDS = 86_400_000;
// 2030-08-05 is a Monday: two weekday nights at R$ 1.000,00 each.
const WEEKDAY_PRICING = { mode: 'weekday', weekdayPrices: [{ weekdays: [0, 1, 2, 3, 4], priceCents: 100_000 }, { weekdays: [5, 6], priceCents: 200_000 }] };
const TOTAL_CENTS = 200_000;

type HoldBody = { code: string; status: string; hold: null | { expiresAt: string; paymentMethod: string; totalCents: number; depositCents: number; balanceCents: number; balanceDueOn: string | null; listPriceCents: number | null; offer: { name: string; discountCents: number } | null; couponDiscountCents: number | null } };
type HistoryEntry = { action: string; actorName: string | null; metadata: { from?: string; to?: string; origin?: string; changes?: { field: string; from?: unknown; to?: unknown }[]; hold?: { totalCents: number } } };

let current = START;
let context: TestContext;
let ownerToken = '';
let tenantId = '';
let ownerId = '';
let counter = 0;

const packages = () => new PackagesService(createReservadaCatalogModule(database));

async function createPackage(params: { readonly name: string; readonly category?: 'lodging' | 'event'; readonly isPriced?: boolean }): Promise<string> {
  const base = { category: params.category ?? 'lodging', priceNote: '', includes: '', notes: '', isPaused: false, priceCents: null, capacity: '', position: 0 } as const;
  const id = (await packages().create({ tenantId, input: { ...base, name: params.name } })).id;
  if (params.isPriced === false) return id;
  const rules = await context.request({ method: 'PUT', path: `/v1/package-rules/${id}`, token: ownerToken, body: { details: { pricing: WEEKDAY_PRICING }, resourceIds: [], holdsCheckoutDay: false } });
  expect(rules.status).toBe(204);
  return id;
}

function nextGuest(): { guestName: string; guestPhone: string; guestEmail: null } {
  counter += 1;
  return { guestName: 'Hóspede Fictício', guestPhone: `00999${String(counter).padStart(6, '0')}`, guestEmail: null };
}

function siteRequest(params: { readonly packageId: string; readonly checkIn: string; readonly checkOut: string; readonly body?: Record<string, unknown> }) {
  const guest = nextGuest();
  return context.request({
    method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: `hold-site-${counter}`,
    body: { kind: 'lodging', packageId: params.packageId, ...guest, checkIn: params.checkIn, checkOut: params.checkOut, guests: 2, notes: '', guestCpf: buildValidCpf(300 + counter), acceptsPrivacy: true, ...params.body },
  });
}

function holdParams(params: { readonly packageId: string; readonly checkIn: string; readonly checkOut: string; readonly phone?: string }): PlaceHoldParams {
  const guest = nextGuest();
  return {
    tenantId, channel: 'panel', ip: '127.0.0.1',
    input: { kind: 'lodging', packageId: params.packageId, ...guest, guestPhone: params.phone ?? guest.guestPhone, checkIn: params.checkIn, checkOut: params.checkOut, guests: 2, adults: 2, children: 0, childrenAges: [], notes: '' },
  };
}

const placeHold = (params: PlaceHoldParams) => context.application.services.placeHold.holdOrRequest(params);
const jobsOf = (reservationId: string) => context.application.reservationJobs.queue.listByReference({ type: 'reservation', id: reservationId });
const rowOf = async (reservationId: string) => (await database.select().from(reservations).where(eq(reservations.id, reservationId)))[0];

async function enablePrepaid(body: Record<string, unknown> = {}): Promise<void> {
  const response = await context.request({ method: 'PUT', path: '/v1/company/booking-rules', token: ownerToken, body: { isPrepaidBookingEnabled: true, paymentPlan: 'deposit', ...body } });
  expect(response.status).toBe(200);
}

beforeAll(async () => {
  context = await createTestContext({ now: () => current });
  ownerToken = await context.loginAsOwner();
  tenantId = (await database.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, SLUG)))[0]?.id ?? '';
  ownerId = (await context.application.services.staffUsersService.list(tenantId))[0]?.id ?? '';
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

describe('prepaid reservation off: the flows keep creating the pending request', () => {
  test('site and panel requests stay pending, with no hold terms and no timer', async () => {
    const packageId = await createPackage({ name: 'Chalé sem sinal' });
    const response = await siteRequest({ packageId, checkIn: '2030-08-05', checkOut: '2030-08-07' });
    expect(response.status).toBe(201);
    const body = dataOf<HoldBody>(response.body);
    expect(body).toMatchObject({ status: 'pending', hold: null });
    const row = await database.select().from(reservations).where(eq(reservations.code, body.code));
    expect(row[0]).toMatchObject({ status: 'pending', holdExpiresAt: null, paymentTotalCents: null, paymentMethod: null });
    expect(await jobsOf(row[0]?.id ?? '')).toEqual([]);
    const panel = await placeHold({ ...holdParams({ packageId, checkIn: '2030-08-12', checkOut: '2030-08-14' }) });
    expect(panel).toMatchObject({ isHold: false, reservation: { status: 'pending', hold: null } });
  });
});

describe('site channel', () => {
  test('a priced stay becomes a hold with the quoted terms; the price and the deadline never come from the client', async () => {
    await enablePrepaid();
    const packageId = await createPackage({ name: 'Chalé do site' });
    const response = await siteRequest({ packageId, checkIn: '2030-08-05', checkOut: '2030-08-07', body: { paymentMethod: 'pix', totalCents: 1, depositCents: 1, holdExpiresAt: '2030-06-15T15:20:00Z' } });
    expect(response.status).toBe(201);
    const body = dataOf<HoldBody>(response.body);
    expect(body.status).toBe('awaiting_payment');
    expect(body.hold).toEqual({ expiresAt: '2030-06-15T16:00:00.000Z', paymentMethod: 'pix', totalCents: TOTAL_CENTS, depositCents: 100_000, balanceCents: 100_000, balanceDueOn: '2030-07-25', listPriceCents: TOTAL_CENTS, offer: null, couponDiscountCents: null });
    const [row] = await database.select().from(reservations).where(eq(reservations.code, body.code));
    expect(row).toMatchObject({ status: 'awaiting_payment', channel: 'site', paymentTotalCents: TOTAL_CENTS, estimatedPriceCents: TOTAL_CENTS });
    expect(row?.holdExpiresAt?.toISOString()).toBe('2030-06-15T16:00:00.000Z');
  });

  test('a payment method the quote does not offer is refused (boleto is only offered far enough from the check-in)', async () => {
    const packageId = await createPackage({ name: 'Chalé perto' });
    const near = new Date(current.getTime() + 3 * DAY_MILLISECONDS).toISOString().slice(0, 10);
    const nearEnd = new Date(current.getTime() + 5 * DAY_MILLISECONDS).toISOString().slice(0, 10);
    const response = await siteRequest({ packageId, checkIn: near, checkOut: nearEnd, body: { paymentMethod: 'boleto' } });
    expect(response.status).toBe(400);
    expect(dataOf<unknown>(response.body)).toBeUndefined();
  });

  test('a package sold on request keeps the pending request even with paid holds on', async () => {
    const packageId = await createPackage({ name: 'Chalé sob consulta', isPriced: false });
    const response = await siteRequest({ packageId, checkIn: '2030-09-02', checkOut: '2030-09-04' });
    expect(response.status).toBe(201);
    expect(dataOf<HoldBody>(response.body)).toMatchObject({ status: 'pending', hold: null });
  });

  test('the expire_hold timer is born with the hold: one job, keyed with a nonce per hold, at the deadline', async () => {
    const packageId = await createPackage({ name: 'Chalé do timer' });
    const response = await siteRequest({ packageId, checkIn: '2030-08-19', checkOut: '2030-08-21' });
    const [row] = await database.select().from(reservations).where(eq(reservations.code, dataOf<HoldBody>(response.body).code));
    const jobs = await jobsOf(row?.id ?? '');
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ kind: 'expire_hold', status: 'pending', ownerRef: tenantId });
    expect(jobs[0]?.runAt.toISOString()).toBe('2030-06-15T16:00:00.000Z');
    expect(jobs[0]?.idempotencyKey).toMatch(new RegExp(`^expire_hold:${row?.id}:[0-9a-f-]{36}$`));
  });
});

describe('panel channel: converting a pending request into a hold', () => {
  const convert = (id: string, body: Record<string, unknown> = {}) => context.request({ method: 'POST', path: `/v1/reservations/${id}/hold`, token: ownerToken, body });

  async function pendingRequest(params: { readonly packageId: string; readonly checkIn: string; readonly checkOut: string }): Promise<string> {
    await context.request({ method: 'PUT', path: '/v1/company/booking-rules', token: ownerToken, body: { isPrepaidBookingEnabled: false } });
    const response = await context.request({ method: 'POST', path: '/v1/reservations', token: ownerToken, body: { kind: 'lodging', packageId: params.packageId, ...nextGuest(), checkIn: params.checkIn, checkOut: params.checkOut, guests: 2, notes: '' } });
    await enablePrepaid();
    expect(response.status).toBe(201);
    return dataOf<{ id: string }>(response.body).id;
  }

  test('the stored estimate becomes the quoted terms, the timer is scheduled and the change is audited with before and after', async () => {
    const packageId = await createPackage({ name: 'Chalé do painel' });
    const id = await pendingRequest({ packageId, checkIn: '2030-10-07', checkOut: '2030-10-09' });
    const canPlaceHold = async () => dataOf<{ canPlaceHold: boolean }>((await context.request({ method: 'GET', path: `/v1/reservations/${id}`, token: ownerToken })).body).canPlaceHold;
    expect(await canPlaceHold()).toBe(true);
    const response = await convert(id, { paymentMethod: 'card' });
    expect(await canPlaceHold()).toBe(false);
    expect(response.status).toBe(200);
    expect(dataOf<{ status: string; hold: HoldBody['hold'] }>(response.body)).toMatchObject({ status: 'awaiting_payment', hold: { paymentMethod: 'card', totalCents: TOTAL_CENTS, depositCents: 100_000, expiresAt: '2030-06-16T15:00:00.000Z' } });
    expect(await jobsOf(id)).toHaveLength(1);
    const detail = dataOf<{ history: HistoryEntry[] }>((await context.request({ method: 'GET', path: `/v1/reservations/${id}`, token: ownerToken })).body);
    const entry = detail.history.find((item) => item.action === 'reservation.status_changed');
    expect(entry?.metadata).toMatchObject({ from: 'pending', to: 'awaiting_payment', origin: 'panel', hold: { totalCents: TOTAL_CENTS } });
    expect(entry?.metadata.changes).toEqual(expect.arrayContaining([{ field: 'status', from: 'pending', to: 'awaiting_payment' }]));
    expect(entry?.actorName).not.toBeNull();
  });

  test('the same reservation converted twice the same day (boleto) gets a live timer both times', async () => {
    const packageId = await createPackage({ name: 'Chalé reaberto' });
    const id = await pendingRequest({ packageId, checkIn: '2031-09-01', checkOut: '2031-09-03' });
    const liveTimers = async () => (await jobsOf(id)).filter((job) => job.kind === 'expire_hold' && job.status === 'pending');
    expect((await convert(id, { paymentMethod: 'boleto' })).status).toBe(200);
    expect(await liveTimers()).toHaveLength(1);
    expect((await context.request({ method: 'POST', path: `/v1/reservations/${id}/status`, token: ownerToken, body: { status: 'refused', note: '' } })).status).toBe(200);
    expect(await liveTimers()).toHaveLength(0);
    expect((await context.request({ method: 'POST', path: `/v1/reservations/${id}/status`, token: ownerToken, body: { status: 'pending', note: '' } })).status).toBe(200);
    expect((await convert(id, { paymentMethod: 'boleto' })).status).toBe(200);
    expect(await liveTimers()).toHaveLength(1);
    expect((await jobsOf(id)).filter((job) => job.kind === 'expire_hold')).toHaveLength(2);
  });

  test('a request edited after it was read for the quote is refused with 409, never priced with stale data', async () => {
    const packageId = await createPackage({ name: 'Chalé editado' });
    const id = await pendingRequest({ packageId, checkIn: '2031-09-08', checkOut: '2031-09-10' });
    const { reservationsService, placeHold: service } = context.application.services;
    const stale = await reservationsService.findRow({ tenantId, reservationId: id });
    const original = reservationsService.findRow.bind(reservationsService);
    reservationsService.findRow = async (params) => ({ ...(await original(params)), updatedAt: new Date(stale.updatedAt.getTime() - 1_000) });
    try {
      await expect(service.convertToHold({ tenantId, reservationId: id, actorId: ownerId, ip: '127.0.0.1' })).rejects.toBeInstanceOf(ReservationChangedMeanwhileError);
    } finally {
      reservationsService.findRow = original;
    }
    expect((await rowOf(id))?.status).toBe('pending');
  });

  test('only a pending request converts: a second conversion and a refused request are rejected', async () => {
    const packageId = await createPackage({ name: 'Chalé repetido' });
    const id = await pendingRequest({ packageId, checkIn: '2030-10-14', checkOut: '2030-10-16' });
    expect((await convert(id)).status).toBe(200);
    expect((await convert(id)).status).toBe(400);
    const second = await pendingRequest({ packageId, checkIn: '2030-10-21', checkOut: '2030-10-23' });
    await context.request({ method: 'POST', path: `/v1/reservations/${second}/status`, token: ownerToken, body: { status: 'refused', note: '' } });
    expect((await convert(second)).status).toBe(400);
  });

  test('a package on request needs the value the team sets; a priced one refuses it', async () => {
    const onRequest = await createPackage({ name: 'Chalé consulta painel', isPriced: false });
    const id = await pendingRequest({ packageId: onRequest, checkIn: '2030-11-04', checkOut: '2030-11-06' });
    expect((await convert(id)).status).toBe(400);
    const converted = await convert(id, { totalCents: 350_000 });
    expect(converted.status).toBe(200);
    expect(dataOf<{ estimatedPriceCents: number; hold: HoldBody['hold'] }>(converted.body)).toMatchObject({ estimatedPriceCents: 350_000, hold: { totalCents: 350_000, depositCents: 175_000 } });
    const priced = await createPackage({ name: 'Chalé preço fixo painel' });
    const pricedId = await pendingRequest({ packageId: priced, checkIn: '2030-11-11', checkOut: '2030-11-13' });
    expect((await convert(pricedId, { totalCents: 1_000 })).status).toBe(400);
  });

  test('a request of another company is not found by this company\'s staff (404) and stays pending', async () => {
    const foreign = await new TenantsService(database).create(buildExtraTenantParams('outra-empresa-sinal'));
    const [other] = await database.insert(reservations).values({
      tenantId: foreign.id, code: 'RES-FRGN1', channel: 'site', kind: 'lodging', guestName: 'Rita Alves', guestPhone: '5500999990001', checkIn: '2032-05-03', checkOut: '2032-05-05', guests: 2, adults: 2, status: 'pending',
    }).returning({ id: reservations.id });
    const response = await convert(other?.id ?? '');
    expect(response.status).toBe(404);
    expect((await rowOf(other?.id ?? ''))?.status).toBe('pending');
  });
});

describe('D1: a lapsed deadline never holds the dates, even with the worker stopped', () => {
  test('the new hold expires the lapsed collider inside its transaction, cancels its timers and succeeds', async () => {
    const packageId = await createPackage({ name: 'Chalé da colisão' });
    const first = await placeHold(holdParams({ packageId, checkIn: '2030-12-02', checkOut: '2030-12-04' }));
    expect(first.isHold).toBe(true);
    await expect(placeHold(holdParams({ packageId, checkIn: '2030-12-02', checkOut: '2030-12-04' }))).rejects.toBeInstanceOf(ReservationDatesUnavailableError);
    const lapsed = new Date(current.getTime() + 25 * 3_600_000);
    current = lapsed;
    try {
      const second = await placeHold(holdParams({ packageId, checkIn: '2030-12-03', checkOut: '2030-12-05' }));
      expect(second).toMatchObject({ isHold: true, reservation: { status: 'awaiting_payment' } });
      expect((await rowOf(first.reservation.id))?.status).toBe('expired');
      // The swept hold keeps its expire_hold (the handler tells the guest once); every other timer is cancelled.
      expect((await jobsOf(first.reservation.id)).map((job) => [job.kind, job.status])).toEqual([['expire_hold', 'pending']]);
      const audit = await database.select().from(auditEvents).where(and(eq(auditEvents.targetId, first.reservation.id), eq(auditEvents.action, 'reservation.status_changed')));
      expect(audit[0]).toMatchObject({ actorKind: 'system', metadata: { from: 'awaiting_payment', to: 'expired', origin: 'hold_deadline' } });
    } finally {
      current = START;
    }
  });
});

describe('the sweep keeps the swept hold\'s expire_hold and cancels its other timers', () => {
  test('a charge_balance timer of the swept hold is cancelled, its expire_hold stays pending', async () => {
    const packageId = await createPackage({ name: 'Chalé da varredura' });
    const first = await placeHold(holdParams({ packageId, checkIn: '2031-05-05', checkOut: '2031-05-07' }));
    await context.application.reservationJobs.scheduler.schedule({ kind: 'charge_balance', tenantId, reservationId: first.reservation.id, runAt: new Date(current.getTime() + 3 * DAY_MILLISECONDS) });
    current = new Date(current.getTime() + 25 * 3_600_000);
    try {
      await placeHold(holdParams({ packageId, checkIn: '2031-05-05', checkOut: '2031-05-07' }));
      const byKind = new Map((await jobsOf(first.reservation.id)).map((job) => [job.kind, job.status]));
      expect(byKind.get('expire_hold')).toBe('pending');
      expect(byKind.get('charge_balance')).toBe('cancelled');
    } finally {
      current = START;
    }
  });

  test('the database clock decides what has lapsed when no clock is injected', async () => {
    const packageId = await createPackage({ name: 'Chalé do relógio' });
    const first = await placeHold(holdParams({ packageId, checkIn: '2031-06-02', checkOut: '2031-06-04' }));
    const services = context.application.services;
    const realClock = new PlaceHoldService({ database, reservationsService: services.reservationsService, quotes: services.quotes, tenantsService: services.tenantsService, scheduler: context.application.reservationJobs.scheduler });
    await database.update(reservations).set({ holdExpiresAt: sql`now() + interval '1 hour'` }).where(eq(reservations.id, first.reservation.id));
    await expect(realClock.holdOrRequest(holdParams({ packageId, checkIn: '2031-06-02', checkOut: '2031-06-04' }))).rejects.toBeInstanceOf(ReservationDatesUnavailableError);
    await database.update(reservations).set({ holdExpiresAt: sql`now() - interval '1 hour'` }).where(eq(reservations.id, first.reservation.id));
    expect((await realClock.holdOrRequest(holdParams({ packageId, checkIn: '2031-06-02', checkOut: '2031-06-04' }))).isHold).toBe(true);
    expect((await rowOf(first.reservation.id))?.status).toBe('expired');
  });
});

describe('concurrency and limits', () => {
  test('the limit counts the e-mail too: simultaneous holds of one e-mail with different phones leave one open and invalidate the older ones, nothing is refused', async () => {
    await enablePrepaid({ maxActiveHoldsPerContact: 1 });
    try {
      const packageId = await createPackage({ name: 'Chalé limite e-mail' });
      const email = 'hospede.ficticio@example.invalid';
      const attempt = (checkIn: string, checkOut: string) => placeHold({ ...holdParams({ packageId, checkIn, checkOut }), input: { ...holdParams({ packageId, checkIn, checkOut }).input, guestEmail: email } });
      const results = await Promise.allSettled([attempt('2031-07-01', '2031-07-03'), attempt('2031-07-08', '2031-07-10'), attempt('2031-07-15', '2031-07-17')]);
      expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(3);
      const [open] = await database.select({ total: sql<number>`count(*)::int` }).from(reservations)
        .where(and(eq(reservations.guestEmail, email), eq(reservations.status, 'awaiting_payment')));
      expect(open?.total).toBe(1);
    } finally {
      await enablePrepaid({ maxActiveHoldsPerContact: 2 });
    }
  });

  test('20 simultaneous holds on the same dates: one succeeds, 19 get the 409', async () => {
    const packageId = await createPackage({ name: 'Chalé concorrente' });
    const results = await Promise.allSettled(Array.from({ length: 20 }, () => placeHold(holdParams({ packageId, checkIn: '2031-01-06', checkOut: '2031-01-08' }))));
    const failures = results.filter((result): result is PromiseRejectedResult => result.status === 'rejected');
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(failures).toHaveLength(19);
    expect(failures.every((failure) => failure.reason instanceof ReservationDatesUnavailableError)).toBe(true);
  });

  test('a contact keeps at most 2 reservations waiting for payment (default), by phone however the number is written; the oldest is invalidated instead of refusing the new one', async () => {
    const packageId = await createPackage({ name: 'Chalé do limite' });
    const phone = '0099977100';
    const first = await placeHold(holdParams({ packageId, checkIn: '2031-02-03', checkOut: '2031-02-05', phone }));
    await placeHold(holdParams({ packageId, checkIn: '2031-02-10', checkOut: '2031-02-12', phone: '+55 00 99977100' }));
    // The third request is not refused: the oldest open reservation is invalidated and its dates are freed.
    const third = await placeHold(holdParams({ packageId, checkIn: '2031-02-17', checkOut: '2031-02-19', phone }));
    expect(third.isHold).toBe(true);
    expect((await rowOf(first.reservation.id))?.status).toBe('expired');
    expect(first.isHold).toBe(true);
    current = new Date(current.getTime() + 25 * 3_600_000);
    try {
      expect((await placeHold(holdParams({ packageId, checkIn: '2031-02-24', checkOut: '2031-02-26', phone }))).isHold).toBe(true);
    } finally {
      current = START;
    }
  });

  test('a new hold for the same dates replaces the contact\'s other unpaid holds for those dates, and keeps the ones for other dates', async () => {
    const packageId = await createPackage({ name: 'Chalé mesmas datas' });
    const otherPackageId = await createPackage({ name: 'Chalé mesmas datas 2' });
    const phone = '0099977200';
    const sameDates = await placeHold(holdParams({ packageId, checkIn: '2031-03-03', checkOut: '2031-03-05', phone }));
    const otherDates = await placeHold(holdParams({ packageId, checkIn: '2031-03-10', checkOut: '2031-03-12', phone }));
    const retry = await placeHold(holdParams({ packageId: otherPackageId, checkIn: '2031-03-03', checkOut: '2031-03-05', phone }));
    expect(retry.isHold).toBe(true);
    expect((await rowOf(sameDates.reservation.id))?.status).toBe('expired');
    expect((await rowOf(otherDates.reservation.id))?.status).toBe('awaiting_payment');
    expect((await rowOf(retry.reservation.id))?.status).toBe('awaiting_payment');
  });

  test('another contact\'s hold for the same dates is never replaced', async () => {
    const packageId = await createPackage({ name: 'Chalé outro contato' });
    const otherPackageId = await createPackage({ name: 'Chalé outro contato 2' });
    const first = await placeHold(holdParams({ packageId, checkIn: '2031-04-07', checkOut: '2031-04-09', phone: '0099977201' }));
    await placeHold(holdParams({ packageId: otherPackageId, checkIn: '2031-04-07', checkOut: '2031-04-09', phone: '0099977202' }));
    expect((await rowOf(first.reservation.id))?.status).toBe('awaiting_payment');
  });

  test('the limit is the company setting', async () => {
    await enablePrepaid({ maxActiveHoldsPerContact: 1 });
    try {
      const packageId = await createPackage({ name: 'Chalé limite um' });
      const phone = '0099977200';
      await placeHold(holdParams({ packageId, checkIn: '2031-03-03', checkOut: '2031-03-05', phone }));
      expect((await placeHold(holdParams({ packageId, checkIn: '2031-03-10', checkOut: '2031-03-12', phone }))).isHold).toBe(true);
      const [open] = await database.select({ total: sql<number>`count(*)::int` }).from(reservations).where(and(eq(reservations.packageId, packageId), eq(reservations.status, 'awaiting_payment')));
      expect(open?.total).toBe(1);
    } finally {
      await enablePrepaid({ maxActiveHoldsPerContact: 2 });
    }
  });

  test('the site never turns the guest away because of reservations waiting for payment: the third request goes through', async () => {
    const packageId = await createPackage({ name: 'Chalé limite site' });
    const guest = nextGuest();
    const send = (checkIn: string, checkOut: string) => context.request({
      method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: `hold-limit-${checkIn}`,
      body: { kind: 'lodging', packageId, ...guest, checkIn, checkOut, guests: 2, notes: '', guestCpf: buildValidCpf(777), acceptsPrivacy: true },
    });
    expect((await send('2031-04-07', '2031-04-09')).status).toBe(201);
    expect((await send('2031-04-14', '2031-04-16')).status).toBe(201);
    expect((await send('2031-04-21', '2031-04-23')).status).toBe(201);
  });
});
