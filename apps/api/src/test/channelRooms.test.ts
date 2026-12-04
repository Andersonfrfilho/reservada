// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { database } from '@/infra/database/connection';
import { auditEvents, channelPushSignals, channelRoomLinks, tenants } from '@/infra/database/schema';
import { createBeds24Rooms } from '@/modules/channels/beds24RoomCreator';
import { planRoomCreation } from '@/modules/channels/channelRoomPlan';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';

import { createFakeChannel, type FakeChannel } from './fakeChannelPort';
import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

setDefaultTimeout(60_000);

const PROPERTY_ID = 372_435;
const fake: FakeChannel = createFakeChannel();
const PATH = '/v1/channels/rooms/from-units';

let context: TestContext;
let ownerToken = '';
let tenantId = '';
const ids: Record<string, string> = {};

type Outcome = { createdCount: number; linkedExistingCount: number; alreadyLinkedCount: number; unmatchedPackageIds: string[]; summary: { links: { packageId: string; externalRoomId: string }[] } };

beforeAll(async () => {
  context = await createTestContext({ channelProviderFactory: fake.factory, channelRoomCreator: fake.roomCreator });
  ownerToken = await context.loginAsOwner();
  const [tenant] = await database.select({ id: tenants.id }).from(tenants);
  tenantId = tenant?.id ?? '';
  const packages = new PackagesService(createReservadaCatalogModule(database));
  const input = { priceCents: 40_000, priceNote: '', includes: '', capacity: '4', notes: '', position: 0, isPaused: false } as const;
  for (const [key, name, category, isPaused] of [
    ['linked', 'Chalé já ligado', 'lodging', false], ['sameName', 'Chalé dois', 'lodging', false], ['fresh', 'Chalé Novo', 'lodging', false],
    ['paused', 'Chalé Pausado', 'lodging', true], ['event', 'Casamento no Campo', 'event', false],
  ] as const) ids[key] = (await packages.create({ tenantId, input: { ...input, name, category, isPaused } })).id;
  expect((await context.request({ method: 'PUT', path: '/v1/channels/connection', token: ownerToken, body: { propertyId: PROPERTY_ID, refreshToken: 'refresh-token-for-tests-0123456789abcdef' } })).status).toBe(200);
  expect((await context.request({ method: 'PUT', path: '/v1/channels/links', token: ownerToken, body: { links: [{ packageId: ids['linked'], externalRoomId: '1001' }] } })).status).toBe(200);
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

describe('create rooms from the lodging units', () => {
  test('only active lodging units without a room: a same-name room is linked, the rest are created and linked; events and paused stay out', async () => {
    const seededLodging = (await new PackagesService(createReservadaCatalogModule(database)).list({ tenantId, category: 'lodging', onlyActive: true })).filter((unit) => !Object.values(ids).includes(unit.id));
    await database.delete(channelPushSignals);
    const response = await context.request({ method: 'POST', path: PATH, token: ownerToken });
    expect(response.status).toBe(200);
    const outcome = dataOf<Outcome>(response.body);
    const links = await database.select().from(channelRoomLinks).where(eq(channelRoomLinks.tenantId, tenantId));
    const roomOf = (packageId: string | undefined) => links.find((link) => link.packageId === packageId)?.externalRoomId;
    expect(roomOf(ids['linked'])).toBe('1001');
    expect(roomOf(ids['sameName'])).toBe('1002');
    expect(Number(roomOf(ids['fresh']))).toBeGreaterThan(2000);
    expect(roomOf(ids['paused'])).toBeUndefined();
    expect(roomOf(ids['event'])).toBeUndefined();
    expect(fake.createdRoomNames).toHaveLength(1);
    expect(fake.createdRoomNames[0]).toContain('Chalé Novo');
    expect(fake.createdRoomNames[0]).not.toContain('Casamento no Campo');
    expect(fake.createdRoomNames[0]).not.toContain('Chalé Pausado');
    expect(outcome).toMatchObject({ createdCount: 1 + seededLodging.length, linkedExistingCount: 1, alreadyLinkedCount: 1, unmatchedPackageIds: [] });
    expect(outcome.summary.links).toHaveLength(links.length);
    expect(await database.select().from(channelPushSignals)).not.toHaveLength(0);
    const audit = await database.select().from(auditEvents).where(eq(auditEvents.action, 'channel_connection.rooms_created'));
    expect(audit).toHaveLength(1);
  });

  test('a second click creates nothing', async () => {
    const response = await context.request({ method: 'POST', path: PATH, token: ownerToken });
    expect(dataOf<Outcome>(response.body)).toMatchObject({ createdCount: 0, linkedExistingCount: 0 });
    expect(fake.createdRoomNames).toHaveLength(1);
  });

  test('without a connection it answers 409', async () => {
    await context.request({ method: 'DELETE', path: '/v1/channels/connection', token: ownerToken });
    expect((await context.request({ method: 'POST', path: PATH, token: ownerToken })).status).toBe(409);
  });
});

describe('planRoomCreation', () => {
  test('matches names ignoring case and spaces, never reuses a linked room', () => {
    const plan = planRoomCreation({
      units: [{ id: 'a', name: '  chalé  UM ' }, { id: 'b', name: 'Chalé dois' }, { id: 'c', name: 'Outro' }],
      rooms: [{ externalRoomId: '1', name: 'Chalé um', unitCount: 1 }, { externalRoomId: '2', name: 'Chalé dois', unitCount: 1 }],
      links: [{ packageId: 'x', externalRoomId: '2' }],
    });
    expect(plan.toLink).toEqual([{ packageId: 'a', externalRoomId: '1' }]);
    expect(plan.toCreate.map((unit) => unit.id)).toEqual(['b', 'c']);
  });
});

describe('createBeds24Rooms', () => {
  test('exchanges the refresh token and posts the rooms to the property, without id', async () => {
    const calls: { url: string; headers: Headers; body: unknown }[] = [];
    await createBeds24Rooms({
      refreshToken: 'rt', propertyId: PROPERTY_ID, rooms: [{ name: 'Chalé Novo', maximumGuests: 4 }, { name: 'Sem limite', maximumGuests: undefined }],
      providerFetch: async (url, init) => {
        calls.push({ url, headers: new Headers(init?.headers), body: init?.body ? JSON.parse(String(init.body)) : undefined });
        return url.endsWith('/authentication/token') ? Response.json({ token: 'access', expiresIn: 86_400 }) : Response.json([{ success: true, new: {} }]);
      },
    });
    expect(calls[0]?.headers.get('refreshToken')).toBe('rt');
    expect(calls[1]?.url).toEndWith('/properties');
    expect(calls[1]?.headers.get('token')).toBe('access');
    expect(calls[1]?.body).toEqual([{ id: PROPERTY_ID, roomTypes: [{ name: 'Chalé Novo', qty: 1, maxPeople: 4 }, { name: 'Sem limite', qty: 1 }] }]);
  });

  test('a token without write permission becomes a clear message', async () => {
    const attempt = createBeds24Rooms({
      refreshToken: 'rt', propertyId: PROPERTY_ID, rooms: [{ name: 'X', maximumGuests: 2 }],
      providerFetch: async (url) => (url.endsWith('/authentication/token') ? Response.json({ token: 'access' }) : new Response('{}', { status: 403 })),
    });
    await expect(attempt).rejects.toThrow('write:properties');
  });

  test('a refused item carries the Beds24 reason', async () => {
    const attempt = createBeds24Rooms({
      refreshToken: 'rt', propertyId: PROPERTY_ID, rooms: [{ name: 'X', maximumGuests: 2 }],
      providerFetch: async (url) => (url.endsWith('/authentication/token') ? Response.json({ token: 'access' }) : Response.json([{ success: false, errors: [{ field: 'name', message: 'name too long' }] }])),
    });
    await expect(attempt).rejects.toThrow('name too long');
  });
});
