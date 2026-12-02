// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { reservations, tenants } from '@/infra/database/schema';
import { GuestCommunityAuthor, toDefaultDisplayName } from '@/modules/content/communityAuthor.adapter';
import { AUTHORING_PER_ACCOUNT_LIMIT, AUTHORING_PER_IP_LIMIT, REPORT_PER_IP_LIMIT } from '@/modules/content/communityRateLimit.constant';
import { GuestsService } from '@/modules/guests/guests.service';
import { TenantsService } from '@/modules/tenants/tenants.service';

import { buildValidCpf } from './cpfFixture';
import { HOOK_TIMEOUT_MILLISECONDS, buildExtraTenantParams, createTestContext, dataOf, signUpGuest, type TestContext } from './testApplication';

setDefaultTimeout(60_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const COMMUNITY_POSTS_PATH = '/v1/content/community/posts';
const NO_STAY = { checkIn: '2020-03-10', checkOut: '2020-03-12' };
let context: TestContext;
let tenantId: string;
let counter = 0;

async function newGuest(): Promise<{ readonly cookie: string; readonly accountId: string }> {
  counter += 1;
  const phone = `(00) 97777-${String(1000 + counter)}`;
  const cookie = await signUpGuest({ context, slug: SLUG, phone, cpf: buildValidCpf(7000 + counter), ip: `community-signup-${counter}`, name: 'Maria Souza' });
  const identity = await author.resolveAuthor({ headers: { cookie } });
  return { cookie, accountId: identity!.accountId };
}

async function addStay(params: { readonly accountId: string; readonly status: string; readonly checkIn: string; readonly checkOut: string; readonly tenant?: string }): Promise<void> {
  counter += 1;
  await database.insert(reservations).values({
    tenantId: params.tenant ?? tenantId, code: `CM-${String(counter).padStart(5, '0')}`, guestAccountId: params.accountId, channel: 'panel', kind: 'lodging',
    guestName: 'Maria Souza', guestPhone: '00977771000', checkIn: params.checkIn, checkOut: params.checkOut, guests: 2, status: params.status,
  });
}

// Authenticate only reads the session tables, so the reservations service is not needed.
const author = new GuestCommunityAuthor(database, new GuestsService(database, {} as never, environment.GUEST_IDENTITY_PEPPER ?? 'test-pepper-with-enough-length'), () => new Date('2031-06-15T12:00:00Z'));
const createPost = (cookie: string, ip: string) => context.request({ method: 'POST', path: COMMUNITY_POSTS_PATH, headers: { cookie }, ip, body: { title: 'Nossa estadia', body: 'Foi ótimo.' } });

beforeAll(async () => {
  context = await createTestContext();
  tenantId = (await new TenantsService(database).findBySlug(SLUG)).id;
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
});

describe('T3.1 community author', () => {
  test('first name plus the initial of the last name', () => {
    expect(toDefaultDisplayName('Maria de Souza')).toBe('Maria S.');
    expect(toDefaultDisplayName('  Maria ')).toBe('Maria');
  });

  test('resolves the guest session to the account and the default display name; invalid session is anonymous', async () => {
    const guest = await newGuest();
    expect(await author.resolveAuthor({ headers: { cookie: guest.cookie } })).toEqual({ companyId: tenantId, accountId: guest.accountId, defaultDisplayName: 'Maria S.' });
    expect(await author.resolveAuthor({ headers: {} })).toBeUndefined();
    expect(await author.resolveAuthor({ headers: { cookie: 'reservada_guest=invalid' } })).toBeUndefined();
  });

  test('no reservation: ineligible', async () => {
    const guest = await newGuest();
    expect(await author.checkEligibility({ companyId: tenantId, accountId: guest.accountId })).toEqual({ eligible: false });
  });

  test('future stay and cancelled stay: ineligible', async () => {
    const guest = await newGuest();
    await addStay({ accountId: guest.accountId, status: 'confirmed', checkIn: '2031-08-01', checkOut: '2031-08-03' });
    await addStay({ accountId: guest.accountId, status: 'cancelled', ...NO_STAY });
    await addStay({ accountId: guest.accountId, status: 'pending', ...NO_STAY });
    expect(await author.checkEligibility({ companyId: tenantId, accountId: guest.accountId })).toEqual({ eligible: false });
  });

  test('completed stay: eligible with the reference month of the most recent check-in; check-out day itself is not over yet', async () => {
    const guest = await newGuest();
    await addStay({ accountId: guest.accountId, status: 'confirmed', ...NO_STAY });
    await addStay({ accountId: guest.accountId, status: 'confirmed', checkIn: '2031-05-20', checkOut: '2031-05-22' });
    await addStay({ accountId: guest.accountId, status: 'confirmed', checkIn: '2031-06-14', checkOut: '2031-06-15' });
    expect(await author.checkEligibility({ companyId: tenantId, accountId: guest.accountId })).toEqual({ eligible: true, referenceMonth: '2031-05' });
  });

  test('a stay in another company does not count', async () => {
    const guest = await newGuest();
    const other = await new TenantsService(database).create(buildExtraTenantParams('outro-estabelecimento-comunidade'));
    await addStay({ accountId: guest.accountId, status: 'confirmed', ...NO_STAY, tenant: other.id });
    expect(await author.checkEligibility({ companyId: tenantId, accountId: guest.accountId })).toEqual({ eligible: false });
  });

  test('company time zone decides when the stay is over', async () => {
    const guest = await newGuest();
    await database.update(tenants).set({ timezone: 'Pacific/Kiritimati' }).where(eq(tenants.id, tenantId));
    await addStay({ accountId: guest.accountId, status: 'confirmed', checkIn: '2031-06-14', checkOut: '2031-06-15' });
    // 2031-06-15T12:00Z is already 2031-06-16 at UTC+14.
    const result = await author.checkEligibility({ companyId: tenantId, accountId: guest.accountId });
    await database.update(tenants).set({ timezone: 'America/Sao_Paulo' }).where(eq(tenants.id, tenantId));
    expect(result).toEqual({ eligible: true, referenceMonth: '2031-06' });
  });

  test('anonymous request to the community routes: 401', async () => {
    expect((await context.request({ method: 'GET', path: COMMUNITY_POSTS_PATH, ip: 'community-anon' })).status).toBe(401);
    expect((await createPost('reservada_guest=invalid', 'community-anon')).status).toBe(401);
  });

  test('guest without a completed stay: 403; with one: creates a draft', async () => {
    const guest = await newGuest();
    expect((await createPost(guest.cookie, 'community-no-stay')).status).toBe(403);
    await addStay({ accountId: guest.accountId, status: 'confirmed', ...NO_STAY });
    const created = await createPost(guest.cookie, 'community-stay');
    expect(created.status).toBe(201);
    const post = dataOf<{ status: string; displayName?: string }>(created.body);
    expect(post.status).toBe('draft');
  });
});

describe('T3.2 community rate limit', () => {
  test('reports: the call after the limit answers 429 with Retry-After and a generic message; another IP is not affected', async () => {
    const reportPath = '/v1/content/public/posts/00000000-0000-4000-8000-000000000000/reports';
    const send = (ip: string) => context.request({ method: 'POST', path: reportPath, ip, body: { reason: 'spam' } });
    for (let call = 0; call < REPORT_PER_IP_LIMIT.limit; call += 1) expect((await send('report-ip-a')).status).not.toBe(429);
    const blocked = await send('report-ip-a');
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(JSON.stringify(blocked.body)).toContain('Muitas tentativas');
    expect((await send('report-ip-b')).status).not.toBe(429);
  });

  test('authoring: per account, even when the IP changes', async () => {
    const guest = await newGuest();
    await addStay({ accountId: guest.accountId, status: 'confirmed', ...NO_STAY });
    const draft = dataOf<{ id: string }>((await createPost(guest.cookie, 'account-limit-0')).body);
    const patch = (ip: string) => context.request({ method: 'PATCH', path: `${COMMUNITY_POSTS_PATH}/${draft.id}`, headers: { cookie: guest.cookie }, ip, body: { title: 'Novo título' } });
    // The create above already used one of the account's calls.
    for (let call = 1; call < AUTHORING_PER_ACCOUNT_LIMIT.limit; call += 1) expect((await patch(`account-limit-${call}`)).status).toBe(200);
    const blocked = await patch('account-limit-new-ip');
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get('retry-after')).not.toBeNull();
  });

  test('authoring: per IP, and another IP is not affected', async () => {
    const send = (ip: string) => context.request({ method: 'POST', path: COMMUNITY_POSTS_PATH, ip, body: { title: 'x', body: 'y' } });
    for (let call = 0; call < AUTHORING_PER_IP_LIMIT.limit; call += 1) expect((await send('authoring-ip-a')).status).toBe(401);
    expect((await send('authoring-ip-a')).status).toBe(429);
    expect((await send('authoring-ip-b')).status).toBe(401);
  });
});
