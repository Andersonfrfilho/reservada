// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { asc, eq } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { auditEvents, reservations, tenants } from '@/infra/database/schema';
import { GuestCommunityAuthor } from '@/modules/content/communityAuthor.adapter';
import { COMMUNITY_GUEST_AUDIT_ACTION } from '@/modules/content/communityAudit.constant';
import { GuestsService } from '@/modules/guests/guests.service';

import { buildValidCpf } from './cpfFixture';
import { HOOK_TIMEOUT_MILLISECONDS, createTestContext, dataOf, signUpGuest, type TestContext } from './testApplication';

setDefaultTimeout(60_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const POSTS_PATH = '/v1/public/content/community/posts';
const SECRET_TITLE = 'Titulo-que-nao-pode-ir-para-a-trilha';
const SECRET_NAME = 'Maria Souza Audit';
const author = new GuestCommunityAuthor(database, new GuestsService(database, {} as never, environment.GUEST_IDENTITY_PEPPER ?? 'test-pepper-with-enough-length'));
let context: TestContext;
let tenantId = '';
let counter = 0;

beforeAll(async () => {
  context = await createTestContext();
  tenantId = (await database.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, SLUG)))[0]?.id ?? '';
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

async function newGuest(options: { readonly hasStay: boolean }): Promise<{ readonly cookie: string; readonly accountId: string; readonly ip: string }> {
  counter += 1;
  const phone = `(00) 93333-${String(1000 + counter)}`;
  const ip = `audit-guest-${counter}`;
  const cookie = await signUpGuest({ context, slug: SLUG, phone, cpf: buildValidCpf(9500 + counter), ip: `audit-signup-${counter}`, name: SECRET_NAME });
  const accountId = (await author.resolveAuthor({ headers: { cookie } }))?.accountId ?? '';
  if (options.hasStay) {
    await database.insert(reservations).values({
      tenantId, code: `AU-${String(counter).padStart(5, '0')}`, guestAccountId: accountId, channel: 'panel', kind: 'lodging',
      guestName: SECRET_NAME, guestPhone: phone.replace(/\D/g, ''), checkIn: '2020-03-10', checkOut: '2020-03-12', guests: 2, adults: 2, status: 'confirmed',
    });
  }
  return { cookie, accountId, ip };
}

const trailOf = (accountId: string) => database.select().from(auditEvents).where(eq(auditEvents.actorId, accountId)).orderBy(asc(auditEvents.createdAt));
const isCommunityAction = (action: string): boolean => action.startsWith('content.community.');

describe('T3.4 guest audit trail', () => {
  test('create, edit, submit and delete each write a row with actor, target, before/after status and origin guest', async () => {
    const guest = await newGuest({ hasStay: true });
    const request = (init: { method: string; path: string; body?: unknown }) => context.request({ ...init, headers: { cookie: guest.cookie }, ip: guest.ip });
    const created = await request({ method: 'POST', path: POSTS_PATH, body: { title: SECRET_TITLE, body: 'Foi ótimo.' } });
    expect(created.status).toBe(201);
    const postId = dataOf<{ id: string }>(created.body).id;
    expect((await request({ method: 'PATCH', path: `${POSTS_PATH}/${postId}`, body: { body: 'Foi ótimo, voltaria.' } })).status).toBe(200);
    expect((await request({ method: 'POST', path: `${POSTS_PATH}/${postId}/submit`, body: { termsAccepted: true } })).status).toBe(200);
    expect((await request({ method: 'DELETE', path: `${POSTS_PATH}/${postId}` })).status).toBe(204);

    const rows = (await trailOf(guest.accountId)).filter((row) => isCommunityAction(row.action));
    expect(rows.map((row) => row.action)).toEqual([
      COMMUNITY_GUEST_AUDIT_ACTION.CREATED, COMMUNITY_GUEST_AUDIT_ACTION.UPDATED, COMMUNITY_GUEST_AUDIT_ACTION.SUBMITTED, COMMUNITY_GUEST_AUDIT_ACTION.DELETED,
    ]);
    for (const row of rows) {
      expect(row).toMatchObject({ tenantId, actorKind: 'guest', actorId: guest.accountId, targetKind: 'content_post', targetId: postId });
      expect(row.metadata['origin']).toBe('guest');
    }
    const statuses = rows.map((row) => [row.metadata['statusBefore'], row.metadata['statusAfter']]);
    expect(statuses[0]).toEqual([null, 'draft']);
    expect(statuses[1]).toEqual(['draft', 'draft']);
    expect(statuses[2]?.[0]).toBe('draft');
    expect(['pending_review', 'published']).toContain(statuses[2]?.[1] as string);
    expect(statuses[3]?.[1]).toBe('archived');
  });

  test('the trail carries ids and statuses only: no title, name or body', async () => {
    const guest = await newGuest({ hasStay: true });
    const created = await context.request({ method: 'POST', path: POSTS_PATH, headers: { cookie: guest.cookie }, ip: guest.ip, body: { title: SECRET_TITLE, body: 'Corpo secreto do post.' } });
    expect(created.status).toBe(201);
    const serialized = JSON.stringify(await trailOf(guest.accountId));
    for (const forbidden of [SECRET_TITLE, 'Corpo secreto', SECRET_NAME, 'Maria', 'Souza']) expect(serialized).not.toContain(forbidden);
  });

  test('refused writes (not eligible, no session) leave no audit row', async () => {
    const guest = await newGuest({ hasStay: false });
    const refused = await context.request({ method: 'POST', path: POSTS_PATH, headers: { cookie: guest.cookie }, ip: guest.ip, body: { title: 'Nada', body: 'Nada.' } });
    expect(refused.status).toBe(403);
    expect((await context.request({ method: 'POST', path: POSTS_PATH, ip: `${guest.ip}-anon`, body: { title: 'Nada', body: 'Nada.' } })).status).toBe(401);
    expect((await trailOf(guest.accountId)).filter((row) => isCommunityAction(row.action))).toEqual([]);
  });
});
