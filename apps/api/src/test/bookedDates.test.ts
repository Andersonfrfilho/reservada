// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { sql } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';

import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

setDefaultTimeout(30_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const BASE = { kind: 'lodging', guestName: 'Rita Alves', guestEmail: null, guests: 2, notes: '' };

let context: TestContext;
let ownerToken: string;
let packageId = '';
let otherPackageId = '';
let phoneCounter = 0;

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
  const [tenant] = await database.select({ id: tenants.id }).from(tenants);
  const packages = new PackagesService(createReservadaCatalogModule(database));
  const input = { category: 'lodging' as const, priceCents: 45_000, priceNote: '', includes: '', capacity: '4', notes: '', position: 0, isPaused: false };
  packageId = (await packages.create({ tenantId: tenant?.id ?? '', input: { ...input, name: 'Chalé Ocupação A' } })).id;
  otherPackageId = (await packages.create({ tenantId: tenant?.id ?? '', input: { ...input, name: 'Chalé Ocupação B' } })).id;
}, 30_000);

afterAll(async () => {
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

async function reserve(params: { readonly checkIn: string; readonly checkOut: string | null; readonly kind?: string; readonly forPackage?: string }): Promise<string> {
  phoneCounter += 1;
  const created = await context.request({
    method: 'POST', path: '/v1/reservations', token: ownerToken,
    body: { ...BASE, kind: params.kind ?? 'lodging', guestPhone: `0098877${String(phoneCounter).padStart(4, '0')}`, packageId: params.forPackage ?? packageId, checkIn: params.checkIn, checkOut: params.checkOut },
  });
  expect(created.status).toBe(201);
  return dataOf<{ id: string }>(created.body).id;
}

function setStatus(id: string, status: string) {
  return context.request({ method: 'POST', path: `/v1/reservations/${id}/status`, token: ownerToken, body: { status, note: '' } });
}

function bookedDates(id: string, from: string, to: string, ip = 'booked-dates') {
  return context.request({ method: 'GET', path: `/v1/public/${SLUG}/packages/${id}/booked-dates?from=${from}&to=${to}`, ip });
}

describe('overlap rule', () => {
  test('a second confirmed reservation over the same nights is refused with 409; a pending one is not', async () => {
    const first = await reserve({ checkIn: '2032-03-10', checkOut: '2032-03-13' });
    expect((await setStatus(first, 'confirmed')).status).toBe(200);
    const overlapping = await reserve({ checkIn: '2032-03-12', checkOut: '2032-03-15' });
    const refused = await setStatus(overlapping, 'confirmed');
    expect(refused.status).toBe(409);
    expect(JSON.stringify(refused.body)).toContain('RESERVATION_DATES_UNAVAILABLE');
    const stillPending = dataOf<{ status: string }>((await context.request({ method: 'GET', path: `/v1/reservations/${overlapping}`, token: ownerToken })).body);
    expect(stillPending.status).toBe('pending');
  });

  test('back-to-back stays (check-out day = next check-in) and other packages do not collide', async () => {
    const next = await reserve({ checkIn: '2032-03-13', checkOut: '2032-03-14' });
    expect((await setStatus(next, 'confirmed')).status).toBe(200);
    const other = await reserve({ checkIn: '2032-03-10', checkOut: '2032-03-13', forPackage: otherPackageId });
    expect((await setStatus(other, 'confirmed')).status).toBe(200);
  });

  test('editing a confirmed reservation onto occupied nights is refused; cancelling frees the nights', async () => {
    const mover = await reserve({ checkIn: '2032-04-01', checkOut: '2032-04-03' });
    expect((await setStatus(mover, 'confirmed')).status).toBe(200);
    const edit = await context.request({ method: 'PATCH', path: `/v1/reservations/${mover}`, token: ownerToken, body: { checkIn: '2032-03-11', checkOut: '2032-03-12' } });
    expect(edit.status).toBe(409);
    expect((await setStatus(mover, 'cancelled')).status).toBe(200);
    const reuse = await reserve({ checkIn: '2032-04-01', checkOut: '2032-04-03' });
    expect((await setStatus(reuse, 'confirmed')).status).toBe(200);
  });

  test('the database constraint itself rejects an overlap written behind the service', async () => {
    const rows = await database.execute(sql`SELECT conname FROM pg_constraint WHERE conname = 'reservations_no_overlap'`);
    expect(rows.length).toBe(1);
    await expect((async () => database.execute(sql`
      INSERT INTO reservations (tenant_id, code, channel, kind, package_id, guest_name, guest_phone, check_in, check_out, guests, status)
      SELECT tenant_id, 'RES-RAW01', 'panel', 'lodging', package_id, 'Raw', '00000000000', check_in, check_out, 1, 'confirmed'
      FROM reservations WHERE package_id = ${packageId} AND status = 'confirmed' LIMIT 1`))()).rejects.toThrow();
  });

  test('event days: a single-day event holds that day only, a dated range holds every day through the end', async () => {
    const single = await reserve({ checkIn: '2032-05-10', checkOut: null, kind: 'event', forPackage: otherPackageId });
    expect((await setStatus(single, 'confirmed')).status).toBe(200);
    const sameDay = await reserve({ checkIn: '2032-05-10', checkOut: null, kind: 'event', forPackage: otherPackageId });
    expect((await setStatus(sameDay, 'confirmed')).status).toBe(409);
    const nextDay = await reserve({ checkIn: '2032-05-11', checkOut: '2032-05-12', kind: 'event', forPackage: otherPackageId });
    expect((await setStatus(nextDay, 'confirmed')).status).toBe(200);
  });
});

describe('GET booked-dates', () => {
  test('lists only confirmed nights as from/to ranges, without any guest data', async () => {
    const response = await bookedDates(packageId, '2032-03-01', '2032-03-31');
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toContain('max-age');
    const data = dataOf<{ packageId: string; ranges: { from: string; to: string }[] }>(response.body);
    expect(data.ranges).toEqual([{ from: '2032-03-10', to: '2032-03-13' }, { from: '2032-03-13', to: '2032-03-14' }]);
    expect(JSON.stringify(response.body)).not.toMatch(/guest|RES-|phone|name/i);
  });

  test('a range outside the booking comes back empty; the check-out day alone is not occupied', async () => {
    expect(dataOf<{ ranges: unknown[] }>((await bookedDates(packageId, '2032-03-14', '2032-03-20')).body).ranges).toEqual([]);
  });

  test('validates the range: bad dates, reversed and longer than 13 months are 400', async () => {
    expect((await bookedDates(packageId, '2032-13-01', '2032-03-31')).status).toBe(400);
    expect((await bookedDates(packageId, '2032-03-31', '2032-03-01')).status).toBe(400);
    expect((await bookedDates(packageId, '2032-01-01', '2033-03-01')).status).toBe(400);
  });

  test('an unknown tenant is 404 and a flood from one IP is rate limited', async () => {
    const unknown = await context.request({ method: 'GET', path: `/v1/public/nao-existe/packages/${packageId}/booked-dates?from=2032-03-01&to=2032-03-31`, ip: 'booked-unknown' });
    expect(unknown.status).toBe(404);
    let last = 200;
    for (let attempt = 0; attempt < 130; attempt += 1) last = (await bookedDates(packageId, '2032-03-01', '2032-03-02', 'booked-flood')).status;
    expect(last).toBe(429);
  });
});

describe('GET occupied-packages (batch)', () => {
  test('answers for every package in one call', async () => {
    const response = await context.request({ method: 'GET', path: `/v1/public/${SLUG}/occupied-packages?from=2032-03-11&to=2032-03-12`, ip: 'occupied' });
    expect(response.status).toBe(200);
    expect(dataOf<{ packageIds: string[] }>(response.body).packageIds.sort()).toEqual([packageId, otherPackageId].sort());
    const free = await context.request({ method: 'GET', path: `/v1/public/${SLUG}/occupied-packages?from=2032-06-01&to=2032-06-05`, ip: 'occupied' });
    expect(dataOf<{ packageIds: string[] }>(free.body).packageIds).toEqual([]);
  });
});

describe('quote requests', () => {
  test('a quote is stored as a pending request of type quote, e-mail optional', async () => {
    const response = await context.request({
      method: 'POST', path: `/v1/public/${SLUG}/quote-requests`, ip: 'quote-1',
      body: { ...BASE, guestPhone: '00988770099', packageId, checkIn: '2032-07-10', checkOut: '2032-07-13', acceptsPrivacy: true },
    });
    expect(response.status).toBe(201);
    const listed = dataOf<{ requestType: string; status: string; packageId: string }[]>((await context.request({ method: 'GET', path: '/v1/reservations?search=0098877009', token: ownerToken })).body);
    expect(listed[0]).toMatchObject({ requestType: 'quote', status: 'pending', packageId });
  });
});
