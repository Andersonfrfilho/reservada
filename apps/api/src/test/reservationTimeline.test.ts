// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { database } from '@/infra/database/connection';
import { blockedDates, bookableResources, packageResources, reservations, tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';
import type { ReservationTimelineView } from '@/modules/reservations/reservationTimeline.types';

import { createTestContext, dataOf, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

setDefaultTimeout(30_000);

const FROM = '2036-12-01';
const TO = '2037-01-01';
let context: TestContext;
let ownerToken = '';
let tenantId = '';
let houseId = '';
let spaceId = '';
let counter = 0;

function insertReservation(params: { readonly packageId: string; readonly status: 'awaiting_payment' | 'confirmed' | 'pending'; readonly checkIn: string; readonly checkOut: string; readonly channel?: string }) {
  counter += 1;
  return database.insert(reservations).values({
    tenantId, code: `T${randomUUID().slice(0, 8)}`, channel: params.channel ?? 'site', kind: 'lodging', packageId: params.packageId,
    guestName: 'Rita Alves', guestPhone: `00977${String(counter).padStart(6, '0')}`, checkIn: params.checkIn, checkOut: params.checkOut, guests: 2, adults: 2,
    status: params.status, holdExpiresAt: params.status === 'awaiting_payment' ? new Date('2036-11-30T15:00:00Z') : null,
    externalSource: params.channel === 'ota' ? 'portal-teste' : null, externalReference: params.channel === 'ota' ? `ref-${counter}` : null,
  });
}

function fetchTimeline(query: string): ReturnType<TestContext['request']> {
  return context.request({ method: 'GET', path: `/v1/reservations/timeline?${query}`, token: ownerToken });
}

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
  const [tenant] = await database.select({ id: tenants.id }).from(tenants);
  tenantId = tenant?.id ?? '';
  const packages = new PackagesService(createReservadaCatalogModule(database));
  const input = { category: 'lodging', priceCents: 40_000, priceNote: '', includes: '', capacity: '4', notes: '', position: 0, isPaused: false } as const;
  houseId = (await packages.create({ tenantId, input: { ...input, name: 'Casa da grade' } })).id;
  const [space] = await database.insert(bookableResources).values({ tenantId, key: 'chale-grade', name: 'Chalé da grade' }).returning({ id: bookableResources.id });
  spaceId = space?.id ?? '';
  const chaletPackageId = (await packages.create({ tenantId, input: { ...input, name: 'Pacote do chalé da grade' } })).id;
  await database.insert(packageResources).values({ tenantId, packageId: chaletPackageId, resourceId: spaceId });
  await insertReservation({ packageId: houseId, status: 'awaiting_payment', checkIn: '2036-12-10', checkOut: '2036-12-12' });
  await insertReservation({ packageId: houseId, status: 'confirmed', checkIn: '2036-12-14', checkOut: '2036-12-16', channel: 'ota' });
  await insertReservation({ packageId: houseId, status: 'pending', checkIn: '2036-12-20', checkOut: '2036-12-22' });
  await insertReservation({ packageId: chaletPackageId, status: 'confirmed', checkIn: '2036-12-05', checkOut: '2036-12-08' });
  await database.insert(blockedDates).values({ tenantId, label: 'Manutenção da piscina', startsOn: '2036-12-18', endsOn: '2036-12-19', mode: 'closed', packageIds: [chaletPackageId] });
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

describe('GET /v1/reservations/timeline', () => {
  test('rows are the bookable spaces and the packages without a space; holds, confirmed, portal, blocks and holidays come back', async () => {
    const response = await fetchTimeline(`from=${FROM}&to=${TO}`);
    expect(response.status).toBe(200);
    const view = dataOf<ReservationTimelineView>(response.body);
    expect(view.resources.map((resource) => resource.label)).toContain('Chalé da grade');
    expect(view.resources.map((resource) => resource.id)).toContain(houseId);
    const onHouse = view.reservations.filter((item) => item.resourceId === houseId);
    expect(onHouse.map((item) => [item.status, item.channel, item.start, item.end])).toEqual([
      ['awaiting_payment', 'site', '2036-12-10', '2036-12-12'], ['confirmed', 'ota', '2036-12-14', '2036-12-16'],
    ]);
    expect(onHouse[0]?.holdExpiresAt).toBe('2036-11-30T15:00:00.000Z');
    expect(onHouse[1]?.externalSource).toBe('portal-teste');
    expect(view.reservations.find((item) => item.resourceId === spaceId)).toMatchObject({ status: 'confirmed', start: '2036-12-05', end: '2036-12-08' });
    expect(view.blocks).toEqual([expect.objectContaining({ resourceId: spaceId, label: 'Manutenção da piscina', start: '2036-12-18', end: '2036-12-20' })]);
    expect(view.markers).toContainEqual({ date: '2036-12-25', kind: 'holiday', label: 'Natal' });
    expect(view.markers).toContainEqual({ date: '2036-12-26', kind: 'long-weekend', label: 'Feriadão: Natal' });
    expect(view.markers).toContainEqual({ date: '2036-12-31', kind: 'high-demand', label: 'Réveillon' });
    expect(view.occupancy).toHaveLength(31);
    const openOn = (date: string): number => view.occupancy.find((day) => day.date === date)?.open ?? 0;
    expect(openOn('2036-12-18')).toBe(openOn('2036-12-17') - 1);
  });

  test('only the window asked for is read, and a bad window is refused', async () => {
    const narrow = dataOf<ReservationTimelineView>((await fetchTimeline('from=2036-12-11&to=2036-12-12')).body);
    expect(narrow.reservations.map((item) => item.status)).toEqual(['awaiting_payment']);
    expect(narrow.blocks).toEqual([]);
    expect((await fetchTimeline('from=2036-12-12&to=2036-12-11')).status).toBe(400);
    expect((await fetchTimeline('from=2036-01-01&to=2037-12-31')).status).toBe(400);
    expect((await fetchTimeline('from=nope&to=2037-01-01')).status).toBe(400);
    expect((await context.request({ method: 'GET', path: `/v1/reservations/timeline?from=${FROM}&to=${TO}` })).status).toBe(401);
  });
});
