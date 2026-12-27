// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { randomUUID } from 'node:crypto';

import { PermanentJobError } from '@adatechnology/job-queue-contracts';
import type { JobRecord } from '@adatechnology/job-queue-contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq, sql } from 'drizzle-orm';

import { database } from '@/infra/database/connection';
import { auditEvents, blockedDates, channelConnections, contacts, channelPushSignals, channelRoomLinks, reservations, tenants } from '@/infra/database/schema';
import { ChannelBookingApplier } from '@/modules/channels/channelBookingApplier';
import { CHANNEL_JOB_REFERENCE_TYPE } from '@/modules/channels/channelConnection.constant';
import { createChannelConnectionVault } from '@/modules/channels/channelConnectionVault';
import { applyPortalMarkup } from '@/modules/channels/channelPricing';
import { createChannelPushHandler } from '@/modules/channels/channelPush.handler';
import { ChannelPushService } from '@/modules/channels/channelPush.service';
import { createChannelPushScheduler } from '@/modules/channels/channelPushScheduler';
import { createChannelState } from '@/modules/channels/channelState';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';
import { ContactsRepository } from '@/modules/contacts/contacts.repository';
import type { NotifyStaffParams } from '@/modules/notification/staffNotifier';
import { MAIL_TEMPLATE_KEY } from '@/modules/mail/mail.constant';
import { RESERVATION_JOB_KIND } from '@/modules/shared/jobs/reservationJob.constant';
import { environment } from '@/config/environment';

import { createFakeChannel, portalBooking, type FakeChannel } from './fakeChannelPort';
import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

setDefaultTimeout(60_000);

const REFRESH_TOKEN = 'refresh-token-for-tests-0123456789abcdef';
const PROPERTY_ID = 372_435;
const fake: FakeChannel = createFakeChannel();

let context: TestContext;
let ownerToken = '';
let tenantId = '';
// The company's only property in this file; two of them are in channelSeveralProperties.test.ts.
let connectionId = '';
let packageA = '';
let packageB = '';
let counter = 0;
const notices: NotifyStaffParams[] = [];

function collectingApplier(): ChannelBookingApplier {
  return new ChannelBookingApplier({ database, packages: new PackagesService(createReservadaCatalogModule(database)), reservationsService: context.application.services.reservationsService, contactsRepository: new ContactsRepository(), notifyStaff: async (notice) => { notices.push(notice); } });
}

async function mailKeysOf(reservationId: string): Promise<string[]> {
  const rows = await database.execute<{ dedupe_key: string }>(sql`SELECT dedupe_key FROM notification.notifications WHERE company_id = ${tenantId} AND dedupe_key LIKE ${`%${reservationId}%`}`);
  return rows.map((row) => row.dedupe_key);
}

async function jobsOfTenant(): Promise<JobRecord[]> {
  return [...(await context.application.reservationJobs.queue.listByReference({ type: CHANNEL_JOB_REFERENCE_TYPE, id: connectionId }))];
}

async function connect(): Promise<void> {
  const response = await context.request({ method: 'PUT', path: '/v1/channels/connection', token: ownerToken, body: { propertyId: PROPERTY_ID, refreshToken: REFRESH_TOKEN } });
  expect(response.status).toBe(200);
  connectionId = dataOf<{ connections: { id: string }[] }>(response.body).connections[0]?.id ?? '';
}

async function link(links: readonly { packageId: string; externalRoomId: string }[]) {
  return context.request({ method: 'PUT', path: '/v1/channels/links', token: ownerToken, body: { links } });
}

function insertReservation(params: { readonly packageId: string; readonly checkIn: string; readonly checkOut: string; readonly status?: string }): Promise<unknown> {
  counter += 1;
  return database.insert(reservations).values({
    tenantId, code: `C${randomUUID().slice(0, 8)}`, channel: 'site', kind: 'lodging', packageId: params.packageId, guestName: 'Rita Alves', guestPhone: `00966${String(counter).padStart(6, '0')}`,
    checkIn: params.checkIn, checkOut: params.checkOut, guests: 2, adults: 2, status: params.status ?? 'confirmed',
  });
}

function pushHandler(now: () => Date = () => new Date()) {
  return createChannelPushHandler({
    push: new ChannelPushService({ database, connections: context.application.services.channelConnections, packages: new PackagesService(createReservadaCatalogModule(database)), now }),
    state: createChannelState(database), scheduler: createChannelPushScheduler(context.application.reservationJobs.queue),
    notifyStaff: async (notice) => { notices.push(notice); }, now,
  });
}

function execution(): Parameters<ReturnType<typeof pushHandler>>[0] {
  return { job: { ownerRef: tenantId, reference: { type: CHANNEL_JOB_REFERENCE_TYPE, id: connectionId } } as unknown as JobRecord, signal: new AbortController().signal };
}

beforeAll(async () => {
  context = await createTestContext({ channelProviderFactory: fake.factory });
  ownerToken = await context.loginAsOwner();
  const [tenant] = await database.select({ id: tenants.id }).from(tenants);
  tenantId = tenant?.id ?? '';
  const input = { category: 'lodging', priceCents: 40_000, priceNote: '', includes: '', capacity: '4', notes: '', position: 0, isPaused: false } as const;
  const packages = new PackagesService(createReservadaCatalogModule(database));
  packageA = (await packages.create({ tenantId, input: { ...input, name: 'Chalé Portal A' } })).id;
  packageB = (await packages.create({ tenantId, input: { ...input, name: 'Chalé Portal B' } })).id;
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

beforeEach(() => { fake.behavior = 'works'; fake.pushes.length = 0; fake.bookings = []; notices.length = 0; });

describe('connection', () => {
  test('connect seals the secrets: no response or row carries them, and a copy moved to another company does not open', async () => {
    await connect();
    const summary = await context.request({ method: 'GET', path: '/v1/channels/connection', token: ownerToken });
    const text = JSON.stringify(summary.body);
    expect(dataOf<{ isConfigured: boolean; connections: { propertyId: number }[] }>(summary.body)).toMatchObject({ isConfigured: true, connections: [{ propertyId: PROPERTY_ID }] });
    expect(text).not.toContain(REFRESH_TOKEN);
    expect(text.toLowerCase()).not.toContain('sealed');
    const [row] = await database.select().from(channelConnections).where(eq(channelConnections.tenantId, tenantId));
    expect(row?.sealedRefreshToken).not.toContain(REFRESH_TOKEN);
    const vault = createChannelConnectionVault({ keyId: environment.SECRET_ENVELOPE_KEY_ID, keyBase64: environment.SECRET_ENVELOPE_KEY ?? '' });
    expect(await vault.open({ tenantId, connectionId, sealed: row?.sealedRefreshToken ?? '', field: 'refreshToken' })).toBe(REFRESH_TOKEN);
    await expect(vault.open({ tenantId: randomUUID(), connectionId, sealed: row?.sealedRefreshToken ?? '', field: 'refreshToken' })).rejects.toThrow();
    await expect(vault.open({ tenantId, connectionId, sealed: row?.sealedRefreshToken ?? '', field: 'webhookSecret' })).rejects.toThrow();
    const audit = await database.select().from(auditEvents).where(eq(auditEvents.action, 'channel_connection.saved'));
    expect(JSON.stringify(audit)).not.toContain(REFRESH_TOKEN);
  });

  test('a refused credential is not stored', async () => {
    await context.request({ method: 'DELETE', path: '/v1/channels/connection', token: ownerToken });
    fake.behavior = 'unauthorized';
    const response = await context.request({ method: 'PUT', path: '/v1/channels/connection', token: ownerToken, body: { propertyId: PROPERTY_ID, refreshToken: REFRESH_TOKEN } });
    expect(response.status).toBe(422);
    expect(await database.select().from(channelConnections)).toHaveLength(0);
    fake.behavior = 'works';
    await connect();
  });

  test('requires the invite or the token, and only one of them', async () => {
    const neither = await context.request({ method: 'PUT', path: '/v1/channels/connection', token: ownerToken, body: { propertyId: PROPERTY_ID } });
    const both = await context.request({ method: 'PUT', path: '/v1/channels/connection', token: ownerToken, body: { propertyId: PROPERTY_ID, refreshToken: REFRESH_TOKEN, inviteCode: 'abc' } });
    expect([neither.status, both.status]).toEqual([400, 400]);
  });

  test('the invite code is exchanged on the server and never returned', async () => {
    const exchanged = 'refresh-from-invite-0123456789abcdef-xyz';
    let seenCode = '';
    const service = new (await import('@/modules/channels/channelConnection.service')).ChannelConnectionService(
      database, createChannelConnectionVault({ keyId: environment.SECRET_ENVELOPE_KEY_ID, keyBase64: environment.SECRET_ENVELOPE_KEY ?? '' }), fake.factory, new PackagesService(createReservadaCatalogModule(database)),
      async (_url, init) => { seenCode = new Headers(init?.headers).get('code') ?? ''; return Response.json({ token: 't', expiresIn: 86_400, refreshToken: exchanged }); },
    );
    const summary = await service.connect({ tenantId, actorId: randomUUID(), ip: '127.0.0.1', propertyId: PROPERTY_ID, inviteCode: 'invite-code-1' });
    expect(seenCode).toBe('invite-code-1');
    expect(JSON.stringify(summary)).not.toContain(exchanged);
    expect(fake.configs.at(-1)?.refreshToken).toBe(exchanged);
    await connect();
  });

  test('links: unknown room, unknown unit and duplicates are refused; a good set is saved', async () => {
    expect((await link([{ packageId: packageA, externalRoomId: '9999' }])).status).toBe(422);
    expect((await link([{ packageId: randomUUID(), externalRoomId: '1001' }])).status).toBe(422);
    expect((await link([{ packageId: packageA, externalRoomId: '1001' }, { packageId: packageB, externalRoomId: '1001' }])).status).toBe(422);
    const saved = await link([{ packageId: packageA, externalRoomId: '1001' }, { packageId: packageB, externalRoomId: '1002' }]);
    expect(saved.status).toBe(200);
    expect(await database.select().from(channelRoomLinks).where(eq(channelRoomLinks.tenantId, tenantId))).toHaveLength(2);
  });
});

describe('push', () => {
  beforeEach(async () => { await database.delete(channelPushSignals); });

  test('changes of one minute become one channel_push job per company (coalesced key)', async () => {
    await database.delete(channelPushSignals);
    const before = (await jobsOfTenant()).length;
    await insertReservation({ packageId: packageA, checkIn: '2036-05-01', checkOut: '2036-05-03' });
    await insertReservation({ packageId: packageB, checkIn: '2036-05-01', checkOut: '2036-05-03' });
    await database.insert(blockedDates).values({ tenantId, label: 'Reforma', startsOn: '2036-06-01', endsOn: '2036-06-02', mode: 'closed' });
    expect((await database.select().from(channelPushSignals)).length).toBe(1);
    await context.application.channelSync.runOnce();
    await context.application.channelSync.runOnce();
    const jobs = (await jobsOfTenant()).filter((job) => job.kind === RESERVATION_JOB_KIND.CHANNEL_PUSH);
    expect(jobs.length - before).toBeLessThanOrEqual(1);
    expect(jobs.at(-1)?.idempotencyKey).toMatch(new RegExp(`^channel_push:${connectionId}:\\d+$`));
    expect(jobs.at(-1)?.runAt.getTime()).toBeGreaterThan(Date.now() - 1000);
    expect(await database.select().from(channelPushSignals)).toHaveLength(0);
  });

  test('a package price change drops a signal too (the catalog has no trigger of ours)', async () => {
    await database.delete(channelPushSignals);
    await context.application.services.packagesService.update({ tenantId, packageId: packageA, changes: { priceCents: 45_000 } });
    expect(await database.select().from(channelPushSignals)).toHaveLength(1);
  });

  test('the handler sends ONE call with every linked room, a year ahead, nights taken closed', async () => {
    // The push starts at today in the company's time zone, which is behind UTC in the evening.
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
    const taken = new Date(Date.now() + 40 * 86_400_000).toISOString().slice(0, 10);
    const takenEnd = new Date(Date.now() + 42 * 86_400_000).toISOString().slice(0, 10);
    await insertReservation({ packageId: packageA, checkIn: taken, checkOut: takenEnd, status: 'awaiting_payment' }).catch(() => undefined);
    await insertReservation({ packageId: packageA, checkIn: taken, checkOut: takenEnd });
    await pushHandler()(execution());
    expect(fake.pushes).toHaveLength(1);
    const updates = fake.pushes[0] ?? [];
    expect(updates.map((update) => update.externalRoomId).sort()).toEqual(['1001', '1002']);
    const roomA = updates.find((update) => update.externalRoomId === '1001');
    expect(roomA?.days.length).toBeGreaterThanOrEqual(365);
    expect(roomA?.days[0]?.date).toBe(today);
    expect(roomA?.days.find((day) => day.date === taken)?.available).toBe(0);
    expect(updates.find((update) => update.externalRoomId === '1002')?.days.find((day) => day.date === taken)?.available).toBe(1);
    const [row] = await database.select().from(channelConnections).where(eq(channelConnections.tenantId, tenantId));
    expect(row?.lastPushAt).not.toBeNull();
    expect(row?.status).toBe('active');
    expect(row?.lastPushSummary?.pushedRooms).toBe(2);
  });

  test('the portal markup grosses up every pushed price, flags no mismatch, asks for a push, is audited and rejects bad bodies and anonymous calls', async () => {
    const pricing = (body: unknown, token: string | null = ownerToken) => context.request({ method: 'PUT', path: '/v1/channels/pricing', ...(token ? { token } : {}), body });
    const rules = await context.request({ method: 'PUT', path: `/v1/package-rules/${packageA}`, token: ownerToken, body: { details: { pricing: { mode: 'weekday', weekdayPrices: [{ weekdays: [0, 1, 2, 3, 4, 5, 6], priceCents: 100_000 }] } }, resourceIds: [], holdsCheckoutDay: false } });
    expect(rules.status).toBe(204);
    fake.pushes.length = 0;
    await pushHandler()(execution());
    const before = fake.pushes[0]?.find((update) => update.externalRoomId === '1001')?.days ?? [];
    const priced = before.filter((day) => day.priceCents !== undefined);
    expect(priced.length).toBeGreaterThan(0);

    expect((await pricing({ markupBasisPoints: 1800, commissions: {} }, null)).status).toBe(401);
    expect((await pricing({ markupBasisPoints: 5001, commissions: {} })).status).toBe(400);
    expect((await pricing({ markupBasisPoints: -1, commissions: {} })).status).toBe(400);
    expect((await pricing({ markupBasisPoints: 12.5, commissions: {} })).status).toBe(400);
    expect((await pricing({ markupBasisPoints: 100, commissions: { unknown_portal: 1000 } })).status).toBe(400);
    expect((await pricing({ markupBasisPoints: 100, commissions: { airbnb: 5001 } })).status).toBe(400);

    await database.delete(channelPushSignals);
    const saved = await pricing({ markupBasisPoints: 1800, commissions: { airbnb: 1700, expedia: 1200, booking_com: null } });
    expect(saved.status).toBe(200);
    const view = dataOf<{ pricing: { markupBasisPoints: number; commissions: { portal: string; percentBasisPoints: number | null }[] } }>(saved.body).pricing;
    expect(view.markupBasisPoints).toBe(1800);
    expect(view.commissions.map((entry) => [entry.portal, entry.percentBasisPoints])).toEqual([['airbnb', 1700], ['booking_com', null], ['despegar', 1500], ['expedia', 1200]]);
    expect(await database.select().from(channelPushSignals)).toHaveLength(1);
    const audit = await database.select().from(auditEvents).where(eq(auditEvents.action, 'channel_connection.portal_pricing_saved'));
    expect(audit.length).toBeGreaterThanOrEqual(1);

    fake.pushes.length = 0;
    await pushHandler()(execution());
    const after = fake.pushes[0]?.find((update) => update.externalRoomId === '1001')?.days ?? [];
    for (const day of priced) {
      const marked = after.find((candidate) => candidate.date === day.date)?.priceCents;
      expect(marked).toBe(applyPortalMarkup({ priceCents: day.priceCents ?? 0, markupBasisPoints: 1800 }));
    }
    const [row] = await database.select().from(channelConnections).where(eq(channelConnections.tenantId, tenantId));
    expect(row?.lastPushSummary?.priceMismatchCount).toBe(0);

    expect((await pricing({ markupBasisPoints: 0, commissions: {} })).status).toBe(200);
  });

  test('temporary failure goes back to the queue; the rate limit asks for a new job at the named time; a refusal breaks the connection and tells the team', async () => {
    fake.behavior = 'temporary';
    await expect(pushHandler()(execution())).rejects.toThrow('temporarily');
    expect((await database.select().from(channelConnections))[0]?.status).toBe('active');
    expect((await database.select().from(channelConnections))[0]?.lastError).toContain('tenta de novo');
    fake.behavior = 'rate_limited';
    const at = new Date('2037-01-01T10:00:00Z');
    await pushHandler(() => at)(execution());
    const retry = (await jobsOfTenant()).find((job) => job.idempotencyKey.includes(':retry:'));
    expect(retry?.runAt.toISOString()).toBe('2037-01-01T10:02:00.000Z');
    fake.behavior = 'unauthorized';
    await expect(pushHandler()(execution())).rejects.toBeInstanceOf(PermanentJobError);
    const [row] = await database.select().from(channelConnections);
    expect(row?.status).toBe('error');
    expect(row?.lastError).not.toContain('refused');
    expect(notices.some((notice) => notice.title.includes('portais'))).toBe(true);
    fake.behavior = 'works';
    await pushHandler()(execution());
    expect((await database.select().from(channelConnections))[0]?.status).toBe('active');
  });
});

describe('portal bookings', () => {
  test('a booking enters the agenda once, as an ota reservation; with no guest data it gets the placeholder', async () => {
    const applier = collectingApplier();
    const booking = portalBooking({ externalBookingId: 'P-1', checkIn: '2037-03-04', checkOut: '2037-03-07' });
    expect(await applier.apply({ tenantId, connectionId, bookings: [booking] })).toMatchObject({ created: 1 });
    expect(await applier.apply({ tenantId, connectionId, bookings: [booking] })).toMatchObject({ created: 0, ignored: 1 });
    const rows = await database.select().from(reservations).where(eq(reservations.externalReference, 'P-1'));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ channel: 'ota', externalSource: 'beds24', status: 'confirmed', packageId: packageA, checkIn: '2037-03-04', checkOut: '2037-03-07', adults: 3, children: 0 });
    expect(rows[0]?.guestName).toBe('Reserva Booking.com');
    expect(rows[0]?.guestEmail).toBeNull();
    expect(notices.filter((notice) => notice.title.startsWith('Nova reserva de'))).toHaveLength(1);
  });

  test('a changed booking moves its dates; a cancelled one frees them; repeated cancellation does nothing', async () => {
    const applier = collectingApplier();
    await applier.apply({ tenantId, connectionId, bookings: [portalBooking({ externalBookingId: 'P-2', checkIn: '2037-04-04', checkOut: '2037-04-07' })] });
    expect(await applier.apply({ tenantId, connectionId, bookings: [portalBooking({ externalBookingId: 'P-2', checkIn: '2037-04-05', checkOut: '2037-04-09' })] })).toMatchObject({ updated: 1 });
    expect((await database.select().from(reservations).where(eq(reservations.externalReference, 'P-2')))[0]).toMatchObject({ checkIn: '2037-04-05', checkOut: '2037-04-09' });
    const cancelled = portalBooking({ externalBookingId: 'P-2', status: 'cancelled', checkIn: '2037-04-05', checkOut: '2037-04-09' });
    expect(await applier.apply({ tenantId, connectionId, bookings: [cancelled] })).toMatchObject({ cancelled: 1 });
    expect(await applier.apply({ tenantId, connectionId, bookings: [cancelled] })).toMatchObject({ cancelled: 0 });
    expect((await database.select().from(reservations).where(eq(reservations.externalReference, 'P-2')))[0]?.status).toBe('cancelled');
    await applier.apply({ tenantId, connectionId, bookings: [portalBooking({ externalBookingId: 'P-3', checkIn: '2037-04-05', checkOut: '2037-04-09' })] });
    expect((await database.select().from(reservations).where(eq(reservations.externalReference, 'P-3')))[0]?.status).toBe('confirmed');
  });

  test('a booking the portal cancelled and confirmed again holds its dates again; one the team cancelled stays cancelled', async () => {
    const applier = collectingApplier();
    const rowOf = async (reference: string) => (await database.select().from(reservations).where(eq(reservations.externalReference, reference)))[0];
    const stay = { checkIn: '2037-04-12', checkOut: '2037-04-14' };
    await applier.apply({ tenantId, connectionId, bookings: [portalBooking({ externalBookingId: 'R-1', ...stay })] });
    await applier.apply({ tenantId, connectionId, bookings: [portalBooking({ externalBookingId: 'R-1', status: 'cancelled', ...stay })] });
    expect(await applier.apply({ tenantId, connectionId, bookings: [portalBooking({ externalBookingId: 'R-1', ...stay })] })).toMatchObject({ updated: 1, created: 0 });
    expect((await rowOf('R-1'))?.status).toBe('confirmed');

    const teamStay = { checkIn: '2037-04-20', checkOut: '2037-04-22' };
    await applier.apply({ tenantId, connectionId, bookings: [portalBooking({ externalBookingId: 'R-2', ...teamStay })] });
    const reservationId = (await rowOf('R-2'))?.id ?? '';
    expect((await context.request({ method: 'POST', path: `/v1/reservations/${reservationId}/status`, token: ownerToken, body: { status: 'cancelled' } })).status).toBe(200);
    expect(await applier.apply({ tenantId, connectionId, bookings: [portalBooking({ externalBookingId: 'R-2', ...teamStay })] })).toMatchObject({ updated: 0, ignored: 1 });
    expect((await rowOf('R-2'))?.status).toBe('cancelled');
  });

  test('a booking confirmed again after its dates were taken is kept pending and the team is told', async () => {
    const applier = collectingApplier();
    const stay = { checkIn: '2037-04-25', checkOut: '2037-04-27' };
    await applier.apply({ tenantId, connectionId, bookings: [portalBooking({ externalBookingId: 'R-3', ...stay })] });
    await applier.apply({ tenantId, connectionId, bookings: [portalBooking({ externalBookingId: 'R-3', status: 'cancelled', ...stay })] });
    await insertReservation({ packageId: packageA, ...stay });
    expect(await applier.apply({ tenantId, connectionId, bookings: [portalBooking({ externalBookingId: 'R-3', ...stay })] })).toMatchObject({ conflicts: 1 });
    const [row] = await database.select().from(reservations).where(eq(reservations.externalReference, 'R-3'));
    expect(row?.status).toBe('pending');
  });

  test('a collision is never dropped: it is kept as a pending reservation and the team is told with both codes', async () => {
    await insertReservation({ packageId: packageA, checkIn: '2037-05-10', checkOut: '2037-05-14' });
    const [taken] = await database.select({ code: reservations.code }).from(reservations).where(eq(reservations.checkIn, '2037-05-10'));
    const applier = collectingApplier();
    expect(await applier.apply({ tenantId, connectionId, bookings: [portalBooking({ externalBookingId: 'P-4', checkIn: '2037-05-11', checkOut: '2037-05-13' })] })).toMatchObject({ conflicts: 1, created: 0 });
    const [kept] = await database.select().from(reservations).where(eq(reservations.externalReference, 'P-4'));
    expect(kept?.status).toBe('pending');
    expect(kept?.statusNote).toContain(taken?.code ?? 'x');
    const alert = notices.find((notice) => notice.title.startsWith('Conflito de datas'));
    expect(alert?.message).toContain(taken?.code ?? 'x');
    expect(alert?.title).toContain(kept?.code ?? 'x');
    expect(await applier.apply({ tenantId, connectionId, bookings: [portalBooking({ externalBookingId: 'P-4', checkIn: '2037-05-11', checkOut: '2037-05-13' })] })).toMatchObject({ conflicts: 0, created: 0 });
  });

  test('a booking in a room with no unit alerts and creates nothing; blocks and pending requests are ignored', async () => {
    const applier = collectingApplier();
    const result = await applier.apply({ tenantId, connectionId, bookings: [
      portalBooking({ externalBookingId: 'P-5', externalRoomId: '7777' }), portalBooking({ externalBookingId: 'P-6', status: 'blocked' }), portalBooking({ externalBookingId: 'P-7', status: 'pending' }),
    ] });
    expect(result).toMatchObject({ unlinkedRooms: 1, ignored: 2, created: 0 });
    expect(notices.some((notice) => notice.title.includes('sem unidade'))).toBe(true);
  });

  test('the guest the portal sends becomes the reservation guest, a contact, and gets the same e-mails as a site booking (with the invite)', async () => {
    const applier = collectingApplier();
    const guest = { name: ' Ana   Souza ', email: 'Ana.123@Guest.Booking.com', phone: '+44 7700 900123' };
    expect(await applier.apply({ tenantId, connectionId, bookings: [portalBooking({ externalBookingId: 'G-1', checkIn: '2037-08-04', checkOut: '2037-08-07', guest })] })).toMatchObject({ created: 1 });
    const [row] = await database.select().from(reservations).where(eq(reservations.externalReference, 'G-1'));
    expect(row).toMatchObject({ guestName: 'Ana Souza', guestEmail: 'ana.123@guest.booking.com', guestPhone: '447700900123' });
    const [contact] = await database.select().from(contacts).where(eq(contacts.id, row?.contactId ?? randomUUID()));
    expect(contact).toMatchObject({ tenantId, phone: '447700900123' });
    const keys = await mailKeysOf(row?.id ?? '');
    expect(keys).toContain(`mail:${MAIL_TEMPLATE_KEY.GUEST_PREBOOKING_RECEIVED}:${row?.id}:created`);
    // The portal already told the team in the panel bell: no second "new booking to check" e-mail.
    expect(keys).not.toContain(`mail:staff-new:${row?.id}`);
  });

  test('invalid guest data stays as the placeholder; no contact, no guest e-mail', async () => {
    const applier = collectingApplier();
    await applier.apply({ tenantId, connectionId, bookings: [portalBooking({ externalBookingId: 'G-2', checkIn: '2037-08-10', checkOut: '2037-08-12', guest: { name: '  ', email: 'não é e-mail', phone: '123' } })] });
    const [row] = await database.select().from(reservations).where(eq(reservations.externalReference, 'G-2'));
    expect(row).toMatchObject({ guestName: 'Reserva Booking.com', guestPhone: '', guestEmail: null, contactId: null });
    expect(await mailKeysOf(row?.id ?? '')).toHaveLength(0);
  });

  test('a later update fills only the placeholders: what the team typed in the panel stays', async () => {
    const applier = collectingApplier();
    const base = { checkIn: '2037-08-20', checkOut: '2037-08-22' } as const;
    await applier.apply({ tenantId, connectionId, bookings: [portalBooking({ externalBookingId: 'G-3', ...base }), portalBooking({ externalBookingId: 'G-4', checkIn: '2037-08-24', checkOut: '2037-08-26' })] });
    await database.update(reservations).set({ guestName: 'Nome digitado pela equipe' }).where(eq(reservations.externalReference, 'G-4'));
    const guest = { name: 'Bruno Lima', email: 'bruno@example.com', phone: '(11) 98888-7777' };
    // Same dates (the portal only added the guest) and a date change: both fill the guest.
    const result = await applier.apply({ tenantId, connectionId, bookings: [
      portalBooking({ externalBookingId: 'G-3', ...base, guest }), portalBooking({ externalBookingId: 'G-4', checkIn: '2037-08-24', checkOut: '2037-08-27', guest }),
    ] });
    expect(result).toMatchObject({ updated: 2 });
    const [filled] = await database.select().from(reservations).where(eq(reservations.externalReference, 'G-3'));
    expect(filled).toMatchObject({ guestName: 'Bruno Lima', guestEmail: 'bruno@example.com', guestPhone: '5511988887777' });
    expect(filled?.contactId).not.toBeNull();
    expect(await mailKeysOf(filled?.id ?? '')).toContain(`mail:${MAIL_TEMPLATE_KEY.GUEST_PREBOOKING_RECEIVED}:${filled?.id}:created`);
    const [edited] = await database.select().from(reservations).where(eq(reservations.externalReference, 'G-4'));
    expect(edited).toMatchObject({ guestName: 'Nome digitado pela equipe', guestEmail: 'bruno@example.com', checkOut: '2037-08-27' });
    // Nothing new: nothing changes the second time.
    expect(await applier.apply({ tenantId, connectionId, bookings: [portalBooking({ externalBookingId: 'G-3', ...base, guest: { ...guest, name: 'Outro Nome' } })] })).toMatchObject({ updated: 0, ignored: 1 });
  });

  test('the pull asks from the last pull minus the overlap and applies what it finds; the worker tick runs it', async () => {
    await database.update(channelConnections).set({ nextPullAt: new Date(Date.now() - 1000), lastPullAt: new Date('2037-01-01T10:00:00Z') }).where(eq(channelConnections.tenantId, tenantId));
    fake.bookings = [portalBooking({ externalBookingId: 'P-8', checkIn: '2037-06-04', checkOut: '2037-06-07' })];
    await context.application.channelSync.runOnce();
    expect(fake.pullSinces.at(-1)?.toISOString()).toBe('2037-01-01T09:55:00.000Z');
    expect(await database.select().from(reservations).where(eq(reservations.externalReference, 'P-8'))).toHaveLength(1);
    const [row] = await database.select().from(channelConnections);
    expect(row?.nextPullAt.getTime()).toBeGreaterThan(Date.now() + 9 * 60_000);
    expect(row?.lastPullAt?.getTime()).toBeGreaterThan(Date.now() - 60_000);
  });
});

describe('webhook', () => {
  const WEBHOOK = '/v1/channels/beds24/webhook';

  test('fail-closed: unknown company 404, wrong or missing secret 401, right secret (header or query) applies the booking once', async () => {
    const generated = await context.request({ method: 'POST', path: '/v1/channels/connection/webhook-secret', token: ownerToken });
    expect(generated.status).toBe(201);
    const { webhookSecret, webhookUrl } = dataOf<{ webhookSecret: string; webhookUrl: string }>(generated.body);
    expect(webhookUrl).toContain(`company=${tenantId}`);
    expect(JSON.stringify((await context.request({ method: 'GET', path: '/v1/channels/connection', token: ownerToken })).body)).not.toContain(webhookSecret);
    fake.bookings = [portalBooking({ externalBookingId: 'W-1', checkIn: '2037-07-04', checkOut: '2037-07-06' })];
    const body = { rawBody: JSON.stringify({ id: 'W-1' }) };
    expect((await context.request({ method: 'POST', path: `${WEBHOOK}?company=${randomUUID()}`, ...body, headers: { 'x-beds24-webhook-secret': webhookSecret } })).status).toBe(404);
    expect((await context.request({ method: 'POST', path: `${WEBHOOK}`, ...body })).status).toBe(404);
    expect((await context.request({ method: 'POST', path: `${WEBHOOK}?company=${tenantId}`, ...body })).status).toBe(401);
    expect((await context.request({ method: 'POST', path: `${WEBHOOK}?company=${tenantId}`, ...body, headers: { 'x-beds24-webhook-secret': 'wrong' } })).status).toBe(401);
    expect(await database.select().from(reservations).where(eq(reservations.externalReference, 'W-1'))).toHaveLength(0);
    expect((await context.request({ method: 'POST', path: `${WEBHOOK}?company=${tenantId}`, ...body, headers: { 'x-beds24-webhook-secret': webhookSecret } })).status).toBe(200);
    expect((await context.request({ method: 'POST', path: `${WEBHOOK}?company=${tenantId}&secret=${webhookSecret}`, ...body })).status).toBe(200);
    expect(await database.select().from(reservations).where(eq(reservations.externalReference, 'W-1'))).toHaveLength(1);
  });

  test('disconnecting removes the connection and the links, and the webhook answers 404', async () => {
    expect((await context.request({ method: 'DELETE', path: '/v1/channels/connection', token: ownerToken })).status).toBe(200);
    expect(await database.select().from(channelConnections)).toHaveLength(0);
    expect(await database.select().from(channelRoomLinks)).toHaveLength(0);
    expect((await context.request({ method: 'POST', path: `${WEBHOOK}?company=${tenantId}`, rawBody: '{}', headers: { 'x-beds24-webhook-secret': 'x' } })).status).toBe(404);
    await database.delete(channelPushSignals);
    await insertReservation({ packageId: packageB, checkIn: '2036-09-01', checkOut: '2036-09-02' });
    expect(await database.select().from(channelPushSignals)).toHaveLength(0);
  });
});
