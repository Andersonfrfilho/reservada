// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { randomUUID } from 'node:crypto';

import type { JobRecord } from '@adatechnology/job-queue-contracts';
import { PermanentJobError } from '@adatechnology/job-queue-contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { auditEvents, channelConnections, channelPushSignals, channelRoomLinks, reservations, tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';
import { CHANNEL_JOB_REFERENCE_TYPE } from '@/modules/channels/channelConnection.constant';
import { createChannelConnectionVault } from '@/modules/channels/channelConnectionVault';
import { createChannelPushHandler } from '@/modules/channels/channelPush.handler';
import { ChannelPushService } from '@/modules/channels/channelPush.service';
import { createChannelPushScheduler } from '@/modules/channels/channelPushScheduler';
import { createChannelState } from '@/modules/channels/channelState';
import type { NotifyStaffParams } from '@/modules/notification/staffNotifier';

import { createFakeChannel, portalBooking, type FakeChannel } from './fakeChannelPort';
import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

setDefaultTimeout(60_000);

const FIRST_PROPERTY = 500_001;
const SECOND_PROPERTY = 500_002;
const REFRESH_TOKEN = 'refresh-token-for-tests-0123456789abcdef';
// Both fakes list the rooms 1001 and 1002: the room number alone must never decide where a booking goes.
const first: FakeChannel = createFakeChannel();
const second: FakeChannel = createFakeChannel();
const channelOf = (propertyId: number): FakeChannel => (propertyId === FIRST_PROPERTY ? first : second);

type Summary = { connections: { id: string; propertyId: number; status: string }[]; links: { packageId: string; connectionId: string; externalRoomId: string }[]; pricing: { markupBasisPoints: number } };
type Failures = { failures: { propertyId: number; message: string }[] };

let context: TestContext;
let ownerToken = '';
let tenantId = '';
let firstId = '';
let secondId = '';
const units: Record<string, string> = {};
const notices: NotifyStaffParams[] = [];

const call = (method: string, path: string, body?: unknown) => context.request({ method, path: `/v1/channels${path}`, token: ownerToken, ...(body === undefined ? {} : { body }) });
const summaryOf = async (): Promise<Summary> => dataOf<Summary>((await call('GET', '/connection')).body);
const reservationOf = async (reference: string) => (await database.select().from(reservations).where(eq(reservations.externalReference, reference)))[0];
const rowOf = async (id: string) => (await database.select().from(channelConnections).where(eq(channelConnections.id, id)))[0];

function runPush(connectionId: string): Promise<void> {
  const handler = createChannelPushHandler({
    push: new ChannelPushService({ database, connections: context.application.services.channelConnections, packages: new PackagesService(createReservadaCatalogModule(database)), now: () => new Date() }),
    state: createChannelState(database), scheduler: createChannelPushScheduler(context.application.reservationJobs.queue), notifyStaff: async (notice) => { notices.push(notice); }, now: () => new Date(),
  });
  return handler({ job: { ownerRef: tenantId, reference: { type: CHANNEL_JOB_REFERENCE_TYPE, id: connectionId } } as unknown as JobRecord, signal: new AbortController().signal });
}

beforeAll(async () => {
  context = await createTestContext({
    channelProviderFactory: (config) => channelOf(config.propertyId).factory(config),
    channelRoomCreator: (params) => channelOf(params.propertyId).roomCreator(params),
    channelContentSender: (params) => channelOf(params.propertyId).contentSender(params),
  });
  ownerToken = await context.loginAsOwner();
  tenantId = (await database.select({ id: tenants.id }).from(tenants))[0]?.id ?? '';
  const packages = new PackagesService(createReservadaCatalogModule(database));
  for (const name of ['Suíte Norte', 'Suíte Sul', 'Suíte Leste', 'Suíte Oeste']) {
    units[name] = (await packages.create({ tenantId, input: { name, category: 'lodging', priceCents: 40_000, priceNote: '', includes: '', capacity: '4', notes: '', position: 0, isPaused: false } })).id;
  }
  expect((await call('PUT', '/connection', { propertyId: FIRST_PROPERTY, refreshToken: REFRESH_TOKEN })).status).toBe(200);
  expect((await call('PUT', '/pricing', { markupBasisPoints: 1500, commissions: {} })).status).toBe(200);
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

beforeEach(() => {
  notices.length = 0;
  for (const channel of [first, second]) { channel.behavior = 'works'; channel.pushes.length = 0; channel.bookings = []; }
});

describe('several properties in one company', () => {
  test('a second property reuses the stored access, sealed again for itself, and starts with the company markup', async () => {
    firstId = (await summaryOf()).connections[0]?.id ?? '';
    const response = await call('PUT', '/connection', { propertyId: SECOND_PROPERTY, fromConnectionId: firstId });
    expect(response.status).toBe(200);
    expect(JSON.stringify(response.body)).not.toContain(REFRESH_TOKEN);
    const summary = dataOf<Summary>(response.body);
    expect(summary.connections.map((connection) => connection.propertyId)).toEqual([FIRST_PROPERTY, SECOND_PROPERTY]);
    secondId = summary.connections[1]?.id ?? '';
    const [one, two] = [await rowOf(firstId), await rowOf(secondId)];
    expect(two?.portalMarkupBasisPoints).toBe(1500);
    const vault = createChannelConnectionVault({ keyId: environment.SECRET_ENVELOPE_KEY_ID, keyBase64: environment.SECRET_ENVELOPE_KEY ?? '' });
    expect(await vault.open({ tenantId, connectionId: secondId, sealed: two?.sealedRefreshToken ?? '', field: 'refreshToken' })).toBe(REFRESH_TOKEN);
    await expect(vault.open({ tenantId, connectionId: secondId, sealed: one?.sealedRefreshToken ?? '', field: 'refreshToken' })).rejects.toThrow();
    const audit = await database.select().from(auditEvents).where(eq(auditEvents.targetId, secondId));
    expect(audit[0]?.metadata).toMatchObject({ propertyId: SECOND_PROPERTY, reusedAccess: true });
    expect(JSON.stringify(audit)).not.toContain(REFRESH_TOKEN);
  });

  test('connecting a property already in the list renews it instead of making another', async () => {
    expect((await call('PUT', '/connection', { propertyId: SECOND_PROPERTY, refreshToken: REFRESH_TOKEN })).status).toBe(200);
    expect((await summaryOf()).connections.map((connection) => connection.id)).toEqual([firstId, secondId]);
  });

  test('a call about one property says which; an id of another company or unknown is 404', async () => {
    expect((await call('POST', '/connection/webhook-secret')).status).toBe(422);
    expect((await call('DELETE', '/connection')).status).toBe(422);
    expect((await call('POST', `/connection/test?connectionId=${randomUUID()}`)).status).toBe(404);
    expect((await call('PUT', '/connection', { propertyId: 500_003, fromConnectionId: randomUUID() })).status).toBe(404);
    const [other] = await database.insert(tenants).values({ slug: `outra-${randomUUID().slice(0, 8)}`, name: 'Outra Pousada', siteSettings: {} as never }).returning({ id: tenants.id });
    const otherId = other?.id ?? '';
    const [foreign] = await database.insert(channelConnections).values({ tenantId: otherId, provider: 'beds24', propertyId: 600_001, sealedRefreshToken: 'x', sealedWebhookSecret: 'x', updatedBy: randomUUID() }).returning({ id: channelConnections.id });
    expect((await call('DELETE', `/connection?connectionId=${foreign?.id}`)).status).toBe(404);
    expect((await call('PUT', '/links', { links: [{ packageId: units['Suíte Norte'], connectionId: foreign?.id, externalRoomId: '1001' }] })).status).toBe(422);
    expect(await rowOf(foreign?.id ?? '')).toBeDefined();
    await database.delete(channelConnections).where(eq(channelConnections.tenantId, otherId));
  });

  test('links: the property is required, the same room number is fine in different properties and refused twice in one', async () => {
    const [north, south] = [units['Suíte Norte'], units['Suíte Sul']];
    expect((await call('PUT', '/links', { links: [{ packageId: north, externalRoomId: '1001' }] })).status).toBe(422);
    expect((await call('PUT', '/links', { links: [{ packageId: north, connectionId: firstId, externalRoomId: '1001' }, { packageId: south, connectionId: firstId, externalRoomId: '1001' }] })).status).toBe(422);
    const saved = await call('PUT', '/links', { links: [{ packageId: north, connectionId: firstId, externalRoomId: '1001' }, { packageId: south, connectionId: secondId, externalRoomId: '1001' }] });
    expect(saved.status).toBe(200);
    expect(dataOf<Summary>(saved.body).links).toHaveLength(2);
  });

  test('one change makes one job per property, and each push carries only the rooms of its property', async () => {
    await context.application.services.packagesService.update({ tenantId, packageId: units['Suíte Norte'] ?? '', changes: { priceCents: 41_000 } });
    await context.application.channelSync.runOnce();
    expect(await database.select().from(channelPushSignals)).toHaveLength(0);
    for (const id of [firstId, secondId]) {
      const jobs = await context.application.reservationJobs.queue.listByReference({ type: CHANNEL_JOB_REFERENCE_TYPE, id });
      expect(jobs.some((job) => job.idempotencyKey.startsWith(`channel_push:${id}:`))).toBe(true);
    }
    await runPush(firstId);
    expect([first.pushes.length, second.pushes.length]).toEqual([1, 0]);
    await runPush(secondId);
    expect([first.pushes[0]?.length, second.pushes[0]?.length]).toEqual([1, 1]);
  });

  test('a property that refuses the access breaks alone: the other keeps pushing and stays active', async () => {
    first.behavior = 'unauthorized';
    await expect(runPush(firstId)).rejects.toBeInstanceOf(PermanentJobError);
    await runPush(secondId);
    expect(second.pushes).toHaveLength(1);
    expect((await summaryOf()).connections.map((connection) => connection.status)).toEqual(['error', 'active']);
    expect(notices.some((notice) => JSON.stringify(notice).includes(String(FIRST_PROPERTY)))).toBe(true);
    first.behavior = 'works';
    await runPush(firstId);
    expect((await rowOf(firstId))?.status).toBe('active');
  });

  test('the pull puts each booking in the unit of the property that brought it, even with the other one down', async () => {
    const due = { nextPullAt: new Date(Date.now() - 1000) };
    await database.update(channelConnections).set(due).where(eq(channelConnections.tenantId, tenantId));
    first.bookings = [portalBooking({ externalBookingId: 'M-1', checkIn: '2037-03-04', checkOut: '2037-03-07' })];
    second.bookings = [portalBooking({ externalBookingId: 'M-2', checkIn: '2037-03-04', checkOut: '2037-03-07' })];
    await context.application.channelSync.runOnce();
    expect((await reservationOf('M-1'))?.packageId).toBe(units['Suíte Norte'] ?? '');
    expect((await reservationOf('M-2'))?.packageId).toBe(units['Suíte Sul'] ?? '');
    await database.update(channelConnections).set(due).where(eq(channelConnections.tenantId, tenantId));
    first.behavior = 'temporary';
    second.bookings = [portalBooking({ externalBookingId: 'M-3', checkIn: '2037-04-04', checkOut: '2037-04-07' })];
    await context.application.channelSync.runOnce();
    expect((await reservationOf('M-3'))?.packageId).toBe(units['Suíte Sul'] ?? '');
  });

  test('the webhook has one address: the secret says which property is speaking, and no secret or a wrong one is 401', async () => {
    const secretOf = async (id: string): Promise<string> => dataOf<{ webhookSecret: string }>((await call('POST', `/connection/webhook-secret?connectionId=${id}`)).body).webhookSecret;
    const [firstSecret, secondSecret] = [await secretOf(firstId), await secretOf(secondId)];
    expect(firstSecret).not.toBe(secondSecret);
    first.bookings = [portalBooking({ externalBookingId: 'M-4', checkIn: '2037-05-04', checkOut: '2037-05-07' })];
    second.bookings = [portalBooking({ externalBookingId: 'M-5', checkIn: '2037-05-04', checkOut: '2037-05-07' })];
    const notify = (id: string, secret?: string) => context.request({ method: 'POST', path: `/v1/channels/beds24/webhook?company=${tenantId}`, rawBody: JSON.stringify({ id, propertyId: FIRST_PROPERTY }), headers: secret ? { 'x-beds24-webhook-secret': secret } : {} });
    expect((await notify('M-5')).status).toBe(401);
    expect((await notify('M-5', 'wrong')).status).toBe(401);
    // The secret of the first property does not reach a booking of the second.
    expect((await notify('M-5', firstSecret)).status).toBe(200);
    expect(await reservationOf('M-5')).toBeUndefined();
    expect((await notify('M-5', secondSecret)).status).toBe(200);
    expect((await reservationOf('M-5'))?.packageId).toBe(units['Suíte Sul'] ?? '');
    expect((await notify('M-4', firstSecret)).status).toBe(200);
    expect((await reservationOf('M-4'))?.packageId).toBe(units['Suíte Norte'] ?? '');
  });

  test('rooms are created in the property chosen for each unit; one that fails is reported and the other goes through', async () => {
    const [east, west] = [units['Suíte Leste'], units['Suíte Oeste']];
    expect((await call('POST', '/rooms/from-units')).status).toBe(422);
    first.behavior = 'temporary';
    const response = await call('POST', '/rooms/from-units', { units: [{ packageId: east, connectionId: firstId }, { packageId: west, connectionId: secondId }] });
    expect(response.status).toBe(200);
    const outcome = dataOf<{ createdCount: number } & Failures>(response.body);
    expect(outcome.createdCount).toBe(1);
    expect(outcome.failures.map((failure) => failure.propertyId)).toEqual([FIRST_PROPERTY]);
    expect(second.createdRoomNames).toEqual([['Suíte Oeste']]);
    const links = await database.select().from(channelRoomLinks).where(eq(channelRoomLinks.tenantId, tenantId));
    expect(links.find((link) => link.packageId === west)?.connectionId).toBe(secondId);
    expect(links.some((link) => link.packageId === east)).toBe(false);
  });

  test('the room list and the texts also survive one property being down; all down is an error', async () => {
    first.behavior = 'temporary';
    const rooms = dataOf<{ rooms: { connectionId: string }[] } & Failures>((await call('GET', '/rooms')).body);
    expect(new Set(rooms.rooms.map((room) => room.connectionId))).toEqual(new Set([secondId]));
    expect(rooms.failures.map((failure) => failure.propertyId)).toEqual([FIRST_PROPERTY]);
    second.behavior = 'temporary';
    expect((await call('GET', '/rooms')).status).toBeGreaterThanOrEqual(500);
    first.behavior = 'works';
    second.behavior = 'works';
    expect((await call('POST', '/rooms/content')).status).toBe(200);
    expect(first.contentSent[0]?.map((room) => room.externalRoomId)).toEqual(['1001']);
    expect(second.contentSent[0]).toHaveLength(2);
  });

  test('disconnecting one property takes only its links', async () => {
    const response = await call('DELETE', `/connection?connectionId=${firstId}`);
    expect(response.status).toBe(200);
    const summary = dataOf<Summary>(response.body);
    expect(summary.connections.map((connection) => connection.id)).toEqual([secondId]);
    expect(summary.links.every((link) => link.connectionId === secondId)).toBe(true);
    expect(summary.links).toHaveLength(2);
  });
});
