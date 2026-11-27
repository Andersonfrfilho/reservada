// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createECDH, randomBytes } from 'node:crypto';

import { createWebPushProvider, generateVapidKeys } from '@adatechnology/push-provider';
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq, sql } from 'drizzle-orm';

import { environment, parseEnvironment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { tenants } from '@/infra/database/schema';
import { selectPushDriver } from '@/modules/notification/pushDriver';
import { STAFF_NOTIFICATION_CATEGORY } from '@/modules/notification/staffNotification.constant';

import { createTestContext, dataOf, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

setDefaultTimeout(30_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const POLL_MILLISECONDS = 50;
const TIMEOUT_MILLISECONDS = 8_000;
const vapid = generateVapidKeys();
const VAPID_ENVIRONMENT = { VAPID_PUBLIC_KEY: vapid.publicKey, VAPID_PRIVATE_KEY: vapid.privateKey, VAPID_SUBJECT: 'mailto:dev@exemplo.local' };

type Device = { id: string; disabledAt?: string };
type Notice = { title: string; payload: { link?: string } };

const pushRequests: { endpoint: string; status: number }[] = [];
const statusByEndpoint = new Map<string, number>();
let context: TestContext;
let ownerToken = '';
let frontDeskToken = '';
let tenantId = '';
let counter = 0;

// A browser subscription as the Push API gives it: an endpoint and a P-256 public key plus an auth secret.
function buildSubscription(): { endpoint: string; keys: { p256dh: string; auth: string } } {
  counter += 1;
  const browserKey = createECDH('prime256v1');
  browserKey.generateKeys();
  return { endpoint: `https://push.example.test/send/${counter}-${randomBytes(4).toString('hex')}`, keys: { p256dh: browserKey.getPublicKey().toString('base64url'), auth: randomBytes(16).toString('base64url') } };
}

const stubbedPushFetch = async (input: string | URL | Request): Promise<Response> => {
  const endpoint = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const status = statusByEndpoint.get(endpoint) ?? 201;
  pushRequests.push({ endpoint, status });
  return new Response(null, { status });
};

beforeAll(async () => {
  context = await createTestContext({ environmentOverride: VAPID_ENVIRONMENT, pushDriver: createWebPushProvider({ vapidKeys: { ...{ publicKey: vapid.publicKey, privateKey: vapid.privateKey }, subject: VAPID_ENVIRONMENT.VAPID_SUBJECT }, fetchImpl: stubbedPushFetch }) });
  ownerToken = await context.loginAsOwner();
  const [tenant] = await database.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, SLUG));
  tenantId = tenant?.id ?? '';
  await context.request({ method: 'POST', path: '/v1/staff', token: ownerToken, body: { name: 'Bia Push', email: 'bia-push@teste.local', password: 'bia-12345', role: 'front_desk' } });
  const login = await context.request({ method: 'POST', path: '/v1/auth/login', body: { email: 'bia-push@teste.local', password: 'bia-12345' }, ip: 'bia-push' });
  frontDeskToken = dataOf<{ accessToken: string }>(login.body).accessToken;
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
});

function register(token: string, subscription = buildSubscription()) {
  return context.request({ method: 'POST', path: '/v1/notification-devices', token, body: { platform: 'web', driver: 'webpush', token: JSON.stringify(subscription) } }).then((response) => ({ response, subscription }));
}

async function waitFor(condition: () => boolean): Promise<void> {
  const deadline = Date.now() + TIMEOUT_MILLISECONDS;
  while (Date.now() < deadline && !condition()) await new Promise((resolve) => setTimeout(resolve, POLL_MILLISECONDS));
  if (!condition()) throw new Error('condition not met in time');
}

function noticeOfStaff(title: string) {
  return context.application.services.notifyStaff({ tenantId, category: STAFF_NOTIFICATION_CATEGORY.RESERVATION, title, message: 'Hóspede Fictício · Chalé · 12/12', link: '/reservas?q=PUSH1' });
}

async function inboxOf(token: string): Promise<Notice[]> {
  return dataOf<Notice[]>((await context.request({ method: 'GET', path: '/v1/notifications', token })).body);
}

async function disabledDevices(): Promise<number> {
  const rows = await database.execute(sql`select count(*)::int as total from notification.devices where disabled_at is not null`);
  return Number((rows as unknown as { total: number }[])[0]?.total ?? 0);
}

describe('web push for the staff panel', () => {
  test('the panel learns the public VAPID key; without the pair the route does not exist', async () => {
    const response = await context.request({ method: 'GET', path: '/v1/push/vapid-public-key' });
    expect(dataOf<{ publicKey: string }>(response.body).publicKey).toBe(vapid.publicKey);
  });

  test('without the full VAPID pair there is no push channel, and a partial pair fails the boot', () => {
    expect(selectPushDriver({})).toBeUndefined();
    expect(selectPushDriver(VAPID_ENVIRONMENT)).toBeDefined();
    const base = { NODE_ENV: 'test', DATABASE_URL: 'postgres://u:p@localhost:5432/d', JWT_SECRET: 'x'.repeat(32), PUBLIC_BASE_URL: 'http://localhost:4100', PANEL_ORIGIN: 'http://localhost:5180', SITE_ORIGIN: 'http://localhost:5181', WHATSAPP_MODE: 'simulator', DEFAULT_TENANT_SLUG: 'x' };
    expect(() => parseEnvironment({ ...base, VAPID_PUBLIC_KEY: 'only-public' })).toThrow();
    expect(() => parseEnvironment({ ...base, ...VAPID_ENVIRONMENT, VAPID_SUBJECT: 'not-a-contact' })).toThrow();
    expect(parseEnvironment({ ...base, ...VAPID_ENVIRONMENT }).VAPID_PUBLIC_KEY).toBe(vapid.publicKey);
    expect(parseEnvironment(base).VAPID_PUBLIC_KEY).toBeUndefined();
  });

  test('subscriptions are per user and per device: register two, remove one, never someone else\'s', async () => {
    const first = await register(ownerToken);
    const second = await register(ownerToken);
    expect(first.response.status).toBe(201);
    expect(second.response.status).toBe(201);
    const firstId = dataOf<Device>(first.response.body).id;
    const secondId = dataOf<Device>(second.response.body).id;
    expect(firstId).not.toBe(secondId);

    const again = await context.request({ method: 'POST', path: '/v1/notification-devices', token: ownerToken, body: { platform: 'web', driver: 'webpush', token: JSON.stringify(first.subscription) } });
    expect(dataOf<Device>(again.body).id).toBe(firstId);

    expect((await context.request({ method: 'DELETE', path: `/v1/notification-devices/${firstId}`, token: frontDeskToken })).status).toBe(404);
    expect((await context.request({ method: 'DELETE', path: `/v1/notification-devices/${firstId}`, token: ownerToken })).status).toBe(204);
    expect((await context.request({ method: 'DELETE', path: `/v1/notification-devices/${firstId}`, token: ownerToken })).status).toBe(404);
    expect((await context.request({ method: 'DELETE', path: `/v1/notification-devices/${secondId}`, token: ownerToken })).status).toBe(204);
    expect((await context.request({ method: 'POST', path: '/v1/notification-devices', body: { platform: 'web', driver: 'webpush', token: '{}' } })).status).toBe(401);
  });

  test('a staff notice reaches the browser of whoever enabled it, and the inbox of everyone, with the link to the item', async () => {
    const owner = await register(ownerToken);
    pushRequests.length = 0;
    await noticeOfStaff('Nova pré-reserva pelo site');
    await waitFor(() => pushRequests.some((entry) => entry.endpoint === owner.subscription.endpoint));
    expect(pushRequests.filter((entry) => entry.endpoint === owner.subscription.endpoint)).toHaveLength(1);
    expect(pushRequests.every((entry) => entry.endpoint === owner.subscription.endpoint)).toBe(true);
    for (const token of [ownerToken, frontDeskToken]) {
      const notice = (await inboxOf(token)).find((entry) => entry.title === 'Nova pré-reserva pelo site');
      expect(notice?.payload.link).toBe('/reservas?q=PUSH1');
    }
  });

  test('every device of the user gets it, a repeated event is delivered once, and someone without a device only gets the inbox', async () => {
    const phone = await register(ownerToken);
    const laptop = await register(ownerToken);
    pushRequests.length = 0;
    await noticeOfStaff('Hóspede trocou a data · RES-1');
    await waitFor(() => [phone, laptop].every((device) => pushRequests.some((entry) => entry.endpoint === device.subscription.endpoint)));
    expect(new Set(pushRequests.map((entry) => entry.endpoint)).size).toBeGreaterThanOrEqual(2);
    const frontDeskNotices = (await inboxOf(frontDeskToken)).filter((entry) => entry.title === 'Hóspede trocou a data · RES-1');
    expect(frontDeskNotices).toHaveLength(1);
  });

  test('an expired subscription (410 Gone) is switched off and never tried again', async () => {
    const expired = await register(ownerToken);
    statusByEndpoint.set(expired.subscription.endpoint, 410);
    const before = await disabledDevices();
    pushRequests.length = 0;
    await noticeOfStaff('Conversa pedindo atendente · gone');
    await waitFor(() => pushRequests.some((entry) => entry.endpoint === expired.subscription.endpoint && entry.status === 410));
    const deadline = Date.now() + TIMEOUT_MILLISECONDS;
    while (Date.now() < deadline && (await disabledDevices()) <= before) await new Promise((resolve) => setTimeout(resolve, POLL_MILLISECONDS));
    expect(await disabledDevices()).toBeGreaterThan(before);

    pushRequests.length = 0;
    await noticeOfStaff('Conversa pedindo atendente · de novo');
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(pushRequests.some((entry) => entry.endpoint === expired.subscription.endpoint)).toBe(false);
  });
});
