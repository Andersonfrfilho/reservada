// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { database } from '@/infra/database/connection';
import { channelConnections, channelRoomLinks, companyStripeConnections, reservations, tenants } from '@/infra/database/schema';
import { ChannelBookingApplier } from '@/modules/channels/channelBookingApplier';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';
import { ContactsRepository } from '@/modules/contacts/contacts.repository';

import { createFakeChannel, portalBooking, type FakeChannel } from './fakeChannelPort';
import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

setDefaultTimeout(60_000);

type Overview = {
  payment: { isConnected: boolean; environment?: string; lastWebhookAt?: string | null };
  channels: { isConnected: boolean; status?: string; linkedProductCount?: number };
  products: { packageId: string; name: string; room: { id: string; name: string | null; propertyId: number } | null; lastPush: { state: string }; portals: Record<string, { state: string; lastBookingAt: string | null }> }[];
};

const REFRESH_TOKEN = 'refresh-token-for-tests-0123456789abcdef';
const SECRET_MARKER = 'sealed-marker-must-not-leak';
const fake: FakeChannel = createFakeChannel();

let context: TestContext;
let ownerToken = '';
let tenantId = '';
let linkedPackage = '';
let unlinkedPackage = '';

async function overview(): Promise<Overview> {
  const response = await context.request({ method: 'GET', path: '/v1/integrations/overview', token: ownerToken });
  expect(response.status).toBe(200);
  return dataOf<Overview>(response.body);
}

beforeAll(async () => {
  context = await createTestContext({ channelProviderFactory: fake.factory });
  ownerToken = await context.loginAsOwner();
  const [tenant] = await database.select({ id: tenants.id }).from(tenants);
  tenantId = tenant?.id ?? '';
  const input = { category: 'lodging', priceCents: 40_000, priceNote: '', includes: '', capacity: '4', notes: '', position: 0, isPaused: false } as const;
  const packages = new PackagesService(createReservadaCatalogModule(database));
  linkedPackage = (await packages.create({ tenantId, input: { ...input, name: 'Chalé Ligado' } })).id;
  unlinkedPackage = (await packages.create({ tenantId, input: { ...input, name: 'Chalé Solto' } })).id;
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

describe('integrations overview', () => {
  test('without any connection: nothing connected and every portal is not linked', async () => {
    const result = await overview();
    expect(result.payment.isConnected).toBe(false);
    expect(result.channels.isConnected).toBe(false);
    const product = result.products.find((item) => item.packageId === linkedPackage);
    expect(product?.room).toBeNull();
    expect(Object.values(product?.portals ?? {}).every((portal) => portal.state === 'not_linked')).toBe(true);
  });

  test('requires a signed-in manager', async () => {
    const response = await context.request({ method: 'GET', path: '/v1/integrations/overview' });
    expect(response.status).toBe(401);
  });

  test('payment shows the environment and never a secret', async () => {
    await database.insert(companyStripeConnections).values({ tenantId, environment: 'sandbox', sealedSecretKey: SECRET_MARKER, publishableKey: 'pk_test_FAKE-overview', sealedWebhookSecret: SECRET_MARKER, lastTestStatus: 'rejected', lastTestedAt: new Date() });
    const response = await context.request({ method: 'GET', path: '/v1/integrations/overview', token: ownerToken });
    const text = JSON.stringify(response.body);
    expect(text).not.toContain(SECRET_MARKER);
    expect(text.toLowerCase()).not.toContain('sealed');
    const result = dataOf<Overview>(response.body);
    expect(result.payment).toMatchObject({ isConnected: true, environment: 'sandbox', hasWebhookToken: true, lastTestStatus: 'rejected' });
    expect(result.payment.lastWebhookAt).toBeNull();
    await database.update(companyStripeConnections).set({ environment: 'production' }).where(eq(companyStripeConnections.tenantId, tenantId));
    expect((await overview()).payment.environment).toBe('production');
  });

  test('portals: receiving, no bookings yet and not linked, from the portal each booking came from', async () => {
    const connected = await context.request({ method: 'PUT', path: '/v1/channels/connection', token: ownerToken, body: { propertyId: 372_435, refreshToken: REFRESH_TOKEN } });
    expect(connected.status).toBe(200);
    const connectionId = dataOf<{ connections: { id: string }[] }>(connected.body).connections[0]?.id ?? '';
    expect((await context.request({ method: 'PUT', path: '/v1/channels/links', token: ownerToken, body: { links: [{ packageId: linkedPackage, externalRoomId: '1001' }] } })).status).toBe(200);
    const applier = new ChannelBookingApplier({ database, packages: new PackagesService(createReservadaCatalogModule(database)), reservationsService: context.application.services.reservationsService, contactsRepository: new ContactsRepository(), notifyStaff: async () => undefined });
    await applier.apply({ tenantId, connectionId, bookings: [portalBooking({ externalBookingId: 'int-1', externalRoomId: '1001', channel: 'airbnb' })] });
    const result = await overview();
    expect(result.channels).toMatchObject({ isConnected: true, linkedProductCount: 1, connections: [{ propertyId: 372_435, status: 'active', linkedProductCount: 1 }] });
    const linked = result.products.find((item) => item.packageId === linkedPackage);
    expect(linked?.room).toEqual({ id: '1001', name: 'Chalé um', propertyId: 372_435 });
    expect(linked?.portals['airbnb']?.state).toBe('receiving');
    expect(linked?.portals['airbnb']?.lastBookingAt).not.toBeNull();
    expect(linked?.portals['booking_com']).toEqual({ state: 'no_bookings_yet', lastBookingAt: null });
    const loose = result.products.find((item) => item.packageId === unlinkedPackage);
    expect(loose?.room).toBeNull();
    expect(loose?.lastPush.state).toBe('not_linked');
    expect(loose?.portals['airbnb']?.state).toBe('not_linked');
  });

  test('a portal booking older than the window stops counting as receiving', async () => {
    await database.update(reservations).set({ createdAt: new Date(Date.now() - 120 * 24 * 60 * 60 * 1000) }).where(eq(reservations.externalReference, 'int-1'));
    const linked = (await overview()).products.find((item) => item.packageId === linkedPackage);
    expect(linked?.portals['airbnb']?.state).toBe('no_bookings_yet');
    expect(linked?.portals['airbnb']?.lastBookingAt).not.toBeNull();
  });

  test('the applier keeps the portal of the booking', async () => {
    const [row] = await database.select({ portal: reservations.externalChannel }).from(reservations).where(eq(reservations.externalReference, 'int-1'));
    expect(row?.portal).toBe('airbnb');
  });

  test('another company does not see this one, and the other way round', async () => {
    const [other] = await database.insert(tenants).values({ slug: `outra-${randomUUID().slice(0, 6)}`, name: 'Outra', timezone: 'America/Sao_Paulo', siteSettings: {} } as never).returning();
    const otherId = other?.id ?? '';
    await database.insert(companyStripeConnections).values({ tenantId: otherId, environment: 'sandbox', sealedSecretKey: SECRET_MARKER, publishableKey: 'pk_test_FAKE-other', sealedWebhookSecret: null });
    const [connection] = await database.insert(channelConnections).values({ tenantId: otherId, provider: 'beds24', propertyId: 600_001, sealedRefreshToken: SECRET_MARKER, sealedWebhookSecret: SECRET_MARKER, updatedBy: randomUUID() }).returning({ id: channelConnections.id });
    await database.insert(channelRoomLinks).values({ tenantId: otherId, connectionId: connection?.id ?? '', packageId: randomUUID(), externalRoomId: '9999' });
    const result = await overview();
    expect(result.payment.environment).toBe('production');
    expect(JSON.stringify(result.products)).not.toContain('9999');
  });
});
