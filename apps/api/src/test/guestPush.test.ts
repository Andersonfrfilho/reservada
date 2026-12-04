// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createECDH, randomBytes } from 'node:crypto';

import { createWebPushProvider, generateVapidKeys } from '@adatechnology/push-provider';
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq, sql } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { guestAccounts, reservations } from '@/infra/database/schema';

import { buildValidCpf } from './cpfFixture';
import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, signUpGuest, type TestContext } from './testApplication';

setDefaultTimeout(30_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const vapid = generateVapidKeys();
const VAPID_ENVIRONMENT = { VAPID_PUBLIC_KEY: vapid.publicKey, VAPID_PRIVATE_KEY: vapid.privateKey, VAPID_SUBJECT: 'mailto:dev@exemplo.local' };
const pushRequests: string[] = [];
let context: TestContext;
let ownerToken = '';
let counter = 0;

function buildSubscription(): { endpoint: string; keys: { p256dh: string; auth: string } } {
  counter += 1;
  const browserKey = createECDH('prime256v1');
  browserKey.generateKeys();
  return { endpoint: `https://push.example.test/guest/${counter}-${randomBytes(4).toString('hex')}`, keys: { p256dh: browserKey.getPublicKey().toString('base64url'), auth: randomBytes(16).toString('base64url') } };
}

async function waitFor(condition: () => boolean): Promise<void> {
  const deadline = Date.now() + 8_000;
  while (Date.now() < deadline && !condition()) await new Promise((resolve) => setTimeout(resolve, 50));
  if (!condition()) throw new Error('condition not met in time');
}

beforeAll(async () => {
  context = await createTestContext({
    environmentOverride: VAPID_ENVIRONMENT,
    pushDriver: createWebPushProvider({ vapidKeys: { publicKey: vapid.publicKey, privateKey: vapid.privateKey, subject: VAPID_ENVIRONMENT.VAPID_SUBJECT }, fetchImpl: async (input) => {
      pushRequests.push(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
      return new Response(null, { status: 201 });
    } }),
  });
  ownerToken = await context.loginAsOwner();
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

describe('the guest\'s phone or browser hears about the reservation, even with the site closed', () => {
  test('the guest turns the notices on; the team confirming the reservation reaches that device once', async () => {
    const key = dataOf<{ key: string | null }>((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/push/vapid-public-key` })).body).key;
    expect(key).toBe(vapid.publicKey);
    const cpf = buildValidCpf(2100);
    const cookie = await signUpGuest({ context, slug: SLUG, phone: '+55 41 99876-1234', cpf, ip: 'guest-push' });
    const path = `/v1/public/${SLUG}/guests/me/push-devices`;
    expect((await context.request({ method: 'POST', path, body: { subscription: JSON.stringify(buildSubscription()) } })).status).toBe(401);
    expect((await context.request({ method: 'POST', path, headers: { cookie }, body: { subscription: '{"endpoint":"http://insecure"}' } })).status).toBe(400);
    const subscription = buildSubscription();
    expect((await context.request({ method: 'POST', path, headers: { cookie }, body: { subscription: JSON.stringify(subscription) } })).status).toBe(201);
    const created = await context.request({ method: 'POST', path: '/v1/reservations', token: ownerToken, body: {
      kind: 'lodging', packageId: null, guestName: 'Hóspede Aviso Fictício', guestPhone: '41998761234', guestEmail: null, checkIn: '2033-05-10', checkOut: '2033-05-12', adults: 2, children: 0, childrenAges: [], notes: '',
    } });
    expect(created.status).toBe(201);
    const reservationId = dataOf<{ id: string }>(created.body).id;
    const [account] = await database.select({ id: guestAccounts.id }).from(guestAccounts).where(eq(guestAccounts.cpfLastDigits, cpf.slice(-3))).orderBy(sql`created_at DESC`).limit(1);
    await database.update(reservations).set({ guestAccountId: account?.id ?? null }).where(eq(reservations.id, reservationId));
    expect((await context.request({ method: 'POST', path: `/v1/reservations/${reservationId}/status`, token: ownerToken, body: { status: 'confirmed', note: '' } })).status).toBe(200);
    await waitFor(() => pushRequests.includes(subscription.endpoint));
    expect(pushRequests.filter((endpoint) => endpoint === subscription.endpoint)).toHaveLength(1);
  });
});
