// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { and, desc, eq } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { auditEvents, guestAccounts, reservations, tenants } from '@/infra/database/schema';
import { GuestCommunityAuthor } from '@/modules/content/communityAuthor.adapter';
import { COMMUNITY_GUEST_AUDIT_ACTION, COMMUNITY_TERMS_VERSION } from '@/modules/content/communityAudit.constant';
import { CONTENT_ADMIN_AUDIT_ACTION } from '@/modules/content/contentAdminAudit.constant';
import { GuestsService } from '@/modules/guests/guests.service';

import { buildValidCpf } from './cpfFixture';
import { HOOK_TIMEOUT_MILLISECONDS, createTestContext, dataOf, signUpGuest, type TestContext } from './testApplication';

setDefaultTimeout(60_000);

type Settings = { communityModeration: string; communityDailyLimit: number; maxImagesPerPost: number };

const SLUG = environment.DEFAULT_TENANT_SLUG;
const author = new GuestCommunityAuthor(database, new GuestsService(database, {} as never, environment.GUEST_IDENTITY_PEPPER ?? 'test-pepper-with-enough-length'));
let context: TestContext;
let ownerToken = '';
let tenantId = '';

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
  tenantId = (await database.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, SLUG)))[0]?.id ?? '';
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

const latestAudit = async (action: string) => (await database.select().from(auditEvents).where(and(eq(auditEvents.tenantId, tenantId), eq(auditEvents.action, action))).orderBy(desc(auditEvents.createdAt)).limit(1))[0];
const putSettings = (body: Settings) => context.request({ method: 'PUT', path: '/v1/content/settings', token: ownerToken, ip: 'admin-audit-ip', body });

describe('content admin audit', () => {
  test('changing the settings records actor, ip and old to new values of the three settings only', async () => {
    const original = dataOf<Settings>((await context.request({ method: 'GET', path: '/v1/content/settings', token: ownerToken })).body);
    const changed: Settings = { communityModeration: original.communityModeration === 'before' ? 'after' : 'before', communityDailyLimit: 7, maxImagesPerPost: 9 };
    expect((await putSettings(changed)).status).toBe(200);
    const row = await latestAudit(CONTENT_ADMIN_AUDIT_ACTION.SETTINGS_UPDATED);
    expect(row).toMatchObject({ tenantId, actorKind: 'staff', targetKind: 'content_settings', targetId: tenantId, ip: 'admin-audit-ip' });
    expect(row?.actorId).toBeTruthy();
    expect(row?.metadata).toEqual({ origin: 'panel', before: original, after: changed });
    expect((await putSettings(original)).status).toBe(200);
  });

  test('a refused settings change (invalid body) leaves no new row', async () => {
    const before = await latestAudit(CONTENT_ADMIN_AUDIT_ACTION.SETTINGS_UPDATED);
    const refused = await putSettings({ communityModeration: 'before', communityDailyLimit: 999, maxImagesPerPost: 9 });
    expect(refused.status).toBe(400);
    expect((await latestAudit(CONTENT_ADMIN_AUDIT_ACTION.SETTINGS_UPDATED))?.id).toBe(before?.id);
  });

  test('resolving a report records the report as target with the post id, and a guest submission records the terms version', async () => {
    const phone = '(00) 93999-1001';
    const cookie = await signUpGuest({ context, slug: SLUG, phone, cpf: buildValidCpf(9900), ip: 'admin-audit-signup', name: 'Ana Lima' });
    const accountId = (await author.resolveAuthor({ headers: { cookie } }))?.accountId ?? '';
    await database.update(guestAccounts).set({ email: 'admin-audit@exemplo.test' }).where(eq(guestAccounts.id, accountId));
    await database.insert(reservations).values({
      tenantId, code: 'AA-00001', guestAccountId: accountId, channel: 'panel', kind: 'lodging', guestName: 'Ana Lima', guestPhone: phone.replace(/\D/g, ''),
      checkIn: '2020-03-10', checkOut: '2020-03-12', guests: 2, adults: 2, status: 'confirmed',
    });
    const guestCall = (init: { method: string; path: string; body?: unknown }) => context.request({ ...init, headers: { cookie }, ip: 'admin-audit-guest' });
    const postId = dataOf<{ id: string }>((await guestCall({ method: 'POST', path: '/v1/public/content/community/posts', body: { title: 'Auditoria', body: 'Texto.' } })).body).id;
    expect((await guestCall({ method: 'POST', path: `/v1/public/content/community/posts/${postId}/submit`, body: { termsAccepted: true } })).status).toBe(200);
    const [submitted] = await database.select().from(auditEvents).where(and(eq(auditEvents.targetId, postId), eq(auditEvents.action, COMMUNITY_GUEST_AUDIT_ACTION.SUBMITTED)));
    expect(submitted?.metadata['termsVersion']).toBe(COMMUNITY_TERMS_VERSION);
    expect(COMMUNITY_TERMS_VERSION).toBe('2');

    expect((await context.request({ method: 'POST', path: `/v1/content/posts/${postId}/approve`, token: ownerToken })).status).toBe(200);
    expect((await context.request({ method: 'POST', path: `/v1/content/public/posts/${postId}/reports`, ip: 'admin-audit-reporter', body: { reason: 'Conteúdo impróprio' } })).status).toBe(202);
    const reports = dataOf<{ id: string; postId: string }[]>((await context.request({ method: 'GET', path: '/v1/content/reports', token: ownerToken })).body);
    const report = reports.find((candidate) => candidate.postId === postId);
    expect(report).toBeDefined();
    expect((await context.request({ method: 'POST', path: `/v1/content/reports/${report?.id}/resolve`, token: ownerToken, ip: 'admin-audit-ip' })).status).toBe(200);
    const row = await latestAudit(CONTENT_ADMIN_AUDIT_ACTION.REPORT_RESOLVED);
    expect(row).toMatchObject({ tenantId, actorKind: 'staff', targetKind: 'content_report', targetId: report?.id, ip: 'admin-audit-ip' });
    expect(row?.metadata).toEqual({ origin: 'panel', postId });
    expect(JSON.stringify(row)).not.toContain('impróprio');
  });
});
