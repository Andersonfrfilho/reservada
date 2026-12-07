// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { database } from '@/infra/database/connection';
import { bookableResources, packageResources, reservationResourceClaims, reservations, tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';

import { createTestContext, dataOf, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

// 20 concurrent transactions against a pool of 10 plus the deadlock timeout make the two race tests slow under load.
setDefaultTimeout(90_000);

const EXCLUSION_VIOLATION = '23P01';
const DEADLOCK_DETECTED = '40P01';
const CHECK_VIOLATION = '23514';
const UNIQUE_VIOLATION = '23505';
const CONCURRENT_HOLDS = 20;
const FUTURE_DEADLINE = () => new Date(Date.now() + 3_600_000);

type NewReservation = {
  readonly status: 'awaiting_payment' | 'confirmed' | 'expired' | 'pending';
  readonly packageId: string;
  readonly checkIn: string;
  readonly checkOut: string;
  readonly holdExpiresAt?: Date | null;
  readonly channel?: string;
  readonly externalSource?: string;
  readonly externalReference?: string;
};

let context: TestContext;
let ownerToken = '';
let tenantId = '';
let packageIds: string[] = [];
let counter = 0;

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
  const [tenant] = await database.select({ id: tenants.id }).from(tenants);
  tenantId = tenant?.id ?? '';
  const packages = new PackagesService(createReservadaCatalogModule(database));
  const input = { category: 'lodging', priceCents: 40_000, priceNote: '', includes: '', capacity: '4', notes: '', position: 0, isPaused: false } as const;
  for (const name of ['Chalé Hold A', 'Chalé Hold B', 'Chalé Hold C', 'Chalé Hold D', 'Chalé Hold E']) {
    packageIds.push((await packages.create({ tenantId, input: { ...input, name } })).id);
  }
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

function insertReservation(params: NewReservation): Promise<unknown> {
  counter += 1;
  return database.insert(reservations).values({
    tenantId, code: `H${randomUUID().slice(0, 8)}`, channel: params.channel ?? 'site', kind: 'lodging', packageId: params.packageId,
    guestName: 'Rita Alves', guestPhone: `00988${String(counter).padStart(6, '0')}`, checkIn: params.checkIn, checkOut: params.checkOut, guests: 2, adults: 2,
    status: params.status, holdExpiresAt: params.holdExpiresAt === undefined ? (params.status === 'awaiting_payment' ? FUTURE_DEADLINE() : null) : params.holdExpiresAt,
    externalSource: params.externalSource ?? null, externalReference: params.externalReference ?? null,
  }).returning({ id: reservations.id });
}

async function insertedId(params: NewReservation): Promise<string> {
  const rows = (await insertReservation(params)) as { id: string }[];
  return rows[0]?.id ?? '';
}

async function failureCode(run: () => Promise<unknown>): Promise<string | undefined> {
  try {
    await run();
    return undefined;
  } catch (error) {
    const failure = error as { code?: string; cause?: { code?: string } };
    return failure.code ?? failure.cause?.code;
  }
}

describe('reservation holds occupy the dates', () => {
  test('a hold awaiting payment blocks a second hold and a confirmation of the same package and nights', async () => {
    const packageId = packageIds[0] ?? '';
    await insertReservation({ status: 'awaiting_payment', packageId, checkIn: '2033-03-10', checkOut: '2033-03-13' });
    expect(await failureCode(() => insertReservation({ status: 'awaiting_payment', packageId, checkIn: '2033-03-12', checkOut: '2033-03-15' }))).toBe(EXCLUSION_VIOLATION);
    expect(await failureCode(() => insertReservation({ status: 'confirmed', packageId, checkIn: '2033-03-11', checkOut: '2033-03-12' }))).toBe(EXCLUSION_VIOLATION);
    expect(await failureCode(() => insertReservation({ status: 'pending', packageId, checkIn: '2033-03-11', checkOut: '2033-03-12' }))).toBeUndefined();
    expect(await failureCode(() => insertReservation({ status: 'awaiting_payment', packageId, checkIn: '2033-03-13', checkOut: '2033-03-14' }))).toBeUndefined();
  });

  test('an expired hold frees the nights, also when the hold already exists', async () => {
    const packageId = packageIds[1] ?? '';
    const holdId = await insertedId({ status: 'awaiting_payment', packageId, checkIn: '2033-04-10', checkOut: '2033-04-12' });
    await database.update(reservations).set({ status: 'expired' }).where(eq(reservations.id, holdId));
    expect(await failureCode(() => insertReservation({ status: 'confirmed', packageId, checkIn: '2033-04-10', checkOut: '2033-04-12' }))).toBeUndefined();
    expect(await failureCode(() => insertReservation({ status: 'expired', packageId, checkIn: '2033-04-10', checkOut: '2033-04-12' }))).toBeUndefined();
  });

  test('the panel maps the conflict to 409 and refuses to set a hold or an expiry by hand', async () => {
    const packageId = packageIds[2] ?? '';
    await insertReservation({ status: 'awaiting_payment', packageId, checkIn: '2033-05-10', checkOut: '2033-05-12' });
    const pendingId = await insertedId({ status: 'pending', packageId, checkIn: '2033-05-11', checkOut: '2033-05-13' });
    const path = `/v1/reservations/${pendingId}/status`;
    const refused = await context.request({ method: 'POST', path, token: ownerToken, body: { status: 'confirmed', note: '' } });
    expect(refused.status).toBe(409);
    expect(JSON.stringify(refused.body)).toContain('RESERVATION_DATES_UNAVAILABLE');
    expect((await context.request({ method: 'POST', path, token: ownerToken, body: { status: 'awaiting_payment', note: '' } })).status).toBe(400);
    expect((await context.request({ method: 'POST', path, token: ownerToken, body: { status: 'expired', note: '' } })).status).toBe(400);
  });

  test('a hold needs its deadline, and the new statuses are filterable in the list', async () => {
    const packageId = packageIds[3] ?? '';
    expect(await failureCode(() => insertReservation({ status: 'awaiting_payment', packageId, checkIn: '2033-06-10', checkOut: '2033-06-12', holdExpiresAt: null }))).toBe(CHECK_VIOLATION);
    await insertReservation({ status: 'awaiting_payment', packageId, checkIn: '2033-06-20', checkOut: '2033-06-22' });
    const listed = await context.request({ method: 'GET', path: '/v1/reservations?status=awaiting_payment,expired&perPage=100', token: ownerToken });
    expect(listed.status).toBe(200);
    const statuses = dataOf<{ status: string }[]>(listed.body).map((row) => row.status);
    expect(statuses).toContain('awaiting_payment');
    expect(statuses).toContain('expired');
    expect(statuses.every((status) => status === 'awaiting_payment' || status === 'expired')).toBe(true);
  });

  test('a portal booking id is unique per tenant; reservations without one never collide', async () => {
    const packageId = packageIds[4] ?? '';
    const portal = { channel: 'ota', externalSource: 'beds24', externalReference: 'B-1' } as const;
    await insertReservation({ status: 'pending', packageId, checkIn: '2033-07-01', checkOut: '2033-07-02', ...portal });
    expect(await failureCode(() => insertReservation({ status: 'pending', packageId, checkIn: '2033-07-05', checkOut: '2033-07-06', ...portal }))).toBe(UNIQUE_VIOLATION);
    expect(await failureCode(() => insertReservation({ status: 'pending', packageId, checkIn: '2033-07-05', checkOut: '2033-07-06', channel: 'ota', externalSource: 'beds24' }))).toBe(CHECK_VIOLATION);
    expect(await failureCode(() => insertReservation({ status: 'pending', packageId, checkIn: '2033-07-07', checkOut: '2033-07-08' }))).toBeUndefined();
    expect(await failureCode(() => insertReservation({ status: 'pending', packageId, checkIn: '2033-07-09', checkOut: '2033-07-10' }))).toBeUndefined();
  });
});

describe('concurrent holds', () => {
  test('20 simultaneous holds on the same package and nights: the database lets exactly one in', async () => {
    const packageId = packageIds[0] ?? '';
    const outcomes = await Promise.all(Array.from({ length: CONCURRENT_HOLDS }, () => failureCode(
      () => insertReservation({ status: 'awaiting_payment', packageId, checkIn: '2033-09-10', checkOut: '2033-09-14' }),
    )));
    expect(outcomes.filter((code) => code === undefined)).toHaveLength(1);
    // Concurrent overlapping inserts end as an exclusion violation or as a deadlock victim; either way nothing double-books.
    expect(outcomes.filter((code) => code === EXCLUSION_VIOLATION || code === DEADLOCK_DETECTED)).toHaveLength(CONCURRENT_HOLDS - 1);
  });

  test('20 simultaneous confirmations over a held night: one 200 and 19 x 409 through the panel', async () => {
    const packageId = packageIds[1] ?? '';
    const ids = await Promise.all(Array.from({ length: CONCURRENT_HOLDS }, () => insertedId({ status: 'pending', packageId, checkIn: '2033-10-10', checkOut: '2033-10-14' })));
    const responses = await Promise.all(ids.map((id) => context.request({ method: 'POST', path: `/v1/reservations/${id}/status`, token: ownerToken, body: { status: 'confirmed', note: '' } })));
    expect(responses.filter((response) => response.status === 200)).toHaveLength(1);
    expect(responses.filter((response) => response.status === 409)).toHaveLength(CONCURRENT_HOLDS - 1);
  });
});

describe('shared spaces count holds too', () => {
  test('two packages on the same space conflict through a hold; an expiry releases the space', async () => {
    const [firstPackage, secondPackage] = [packageIds[0] ?? '', packageIds[1] ?? ''];
    const [space] = await database.insert(bookableResources).values({ tenantId, key: `space-${randomUUID().slice(0, 6)}`, name: 'Casa principal' }).returning();
    await database.insert(packageResources).values([firstPackage, secondPackage].map((packageId) => ({ tenantId, packageId, resourceId: space?.id ?? '' })));
    const holdId = await insertedId({ status: 'awaiting_payment', packageId: firstPackage, checkIn: '2033-11-10', checkOut: '2033-11-13' });
    const claims = await database.select().from(reservationResourceClaims).where(eq(reservationResourceClaims.reservationId, holdId));
    expect(claims).toHaveLength(1);
    expect(await failureCode(() => insertReservation({ status: 'awaiting_payment', packageId: secondPackage, checkIn: '2033-11-12', checkOut: '2033-11-14' }))).toBe(EXCLUSION_VIOLATION);
    await database.update(reservations).set({ status: 'expired' }).where(eq(reservations.id, holdId));
    expect(await database.select().from(reservationResourceClaims).where(eq(reservationResourceClaims.reservationId, holdId))).toHaveLength(0);
    expect(await failureCode(() => insertReservation({ status: 'awaiting_payment', packageId: secondPackage, checkIn: '2033-11-12', checkOut: '2033-11-14' }))).toBeUndefined();
  });
});
