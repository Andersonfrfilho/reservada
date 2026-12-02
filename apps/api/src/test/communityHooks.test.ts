// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { and, eq } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { auditEvents, guestAccounts, reservations, tenants } from '@/infra/database/schema';
import { GuestCommunityAuthor } from '@/modules/content/communityAuthor.adapter';
import { COMMUNITY_REVIEW_AUDIT_ACTION } from '@/modules/content/communityHooks';
import { GuestsService } from '@/modules/guests/guests.service';

import { buildValidCpf } from './cpfFixture';
import { listOutbox, markedSubject, settleMail, waitForMail } from './mailSupport';
import { HOOK_TIMEOUT_MILLISECONDS, createTestContext, dataOf, signUpGuest, type TestContext } from './testApplication';

setDefaultTimeout(60_000);

type Notice = { id: string; category: string; title: string; body: string; payload: { link?: string } };

const SLUG = environment.DEFAULT_TENANT_SLUG;
const POSTS_PATH = '/v1/content/community/posts';
const NOTE_WITH_MARKUP = 'Tire o nome da vizinha <script>alert(1)</script> & revise.';
// Authenticate only reads the session tables, so the reservations service is not needed.
const author = new GuestCommunityAuthor(database, new GuestsService(database, {} as never, environment.GUEST_IDENTITY_PEPPER ?? 'test-pepper-with-enough-length'));
let context: TestContext;
let ownerToken = '';
let tenantId = '';
let counter = 0;

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
  tenantId = (await database.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, SLUG)))[0]?.id ?? '';
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

async function newGuest(): Promise<{ readonly cookie: string; readonly email: string; readonly accountId: string }> {
  counter += 1;
  const phone = `(00) 95555-${String(1000 + counter)}`;
  const cookie = await signUpGuest({ context, slug: SLUG, phone, cpf: buildValidCpf(9100 + counter), ip: `hooks-signup-${counter}`, name: 'Maria Souza' });
  const email = `hospede-hooks-${counter}@exemplo.test`;
  const accountId = (await author.resolveAuthor({ headers: { cookie } }))?.accountId ?? '';
  await database.update(guestAccounts).set({ email }).where(eq(guestAccounts.id, accountId));
  await database.insert(reservations).values({
    tenantId, code: `HK-${String(counter).padStart(5, '0')}`, guestAccountId: accountId, channel: 'panel', kind: 'lodging',
    guestName: 'Maria Souza', guestPhone: phone.replace(/\D/g, ''), checkIn: '2020-03-10', checkOut: '2020-03-12', guests: 2, adults: 2, status: 'confirmed',
  });
  return { cookie, email, accountId };
}

async function submitPost(guest: { readonly cookie: string }, title: string): Promise<string> {
  const created = await context.request({ method: 'POST', path: POSTS_PATH, headers: { cookie: guest.cookie }, ip: `hooks-author-${counter}`, body: { title, body: 'Foi ótimo.' } });
  expect(created.status).toBe(201);
  const id = dataOf<{ id: string }>(created.body).id;
  const submitted = await context.request({ method: 'POST', path: `${POSTS_PATH}/${id}/submit`, headers: { cookie: guest.cookie }, ip: `hooks-author-${counter}`, body: { termsAccepted: true } });
  expect(submitted.status).toBe(200);
  return id;
}

const staffPost = (path: string, body?: unknown) => context.request({ method: 'POST', path: `/v1/content/posts/${path}`, token: ownerToken, ...(body ? { body } : {}) });

async function bellOf(titleStart: string): Promise<Notice[]> {
  const response = await context.request({ method: 'GET', path: '/v1/notifications', token: ownerToken });
  return dataOf<Notice[]>(response.body).filter((notice) => notice.title.startsWith(titleStart));
}

describe('T3.3 staff bell', () => {
  test('a submitted post puts exactly one notice in the inbox, linking to the pending tab, with no title or guest name', async () => {
    const guest = await newGuest();
    const before = (await bellOf('Novo post de hóspede aguardando aprovação')).length;
    await submitPost(guest, 'Título sigiloso do post');
    const notices = await bellOf('Novo post de hóspede aguardando aprovação');
    expect(notices).toHaveLength(before + 1);
    const notice = notices[0]!;
    expect(notice.payload.link).toBe('/novidades?tab=pending_review&origin=community');
    expect(JSON.stringify(notice)).not.toContain('Título sigiloso');
    expect(JSON.stringify(notice)).not.toContain('Maria');
  });

  test('a report on a published community post notifies the team once', async () => {
    const guest = await newGuest();
    const id = await submitPost(guest, 'Post para denunciar');
    expect((await staffPost(`${id}/approve`)).status).toBe(200);
    const before = (await bellOf('Nova denúncia em post de hóspede')).length;
    const reported = await context.request({ method: 'POST', path: `/v1/content/public/posts/${id}/reports`, ip: `hooks-report-${counter}`, body: { reason: 'Conteúdo impróprio' } });
    expect(reported.status).toBe(202);
    const notices = await bellOf('Nova denúncia em post de hóspede');
    expect(notices).toHaveLength(before + 1);
    expect(notices[0]?.payload.link).toBe('/novidades?origin=community');
  });
});

describe('T3.3 staff bell dedupe', () => {
  test('two reports on the same post leave one notice per staff member', async () => {
    const guest = await newGuest();
    const id = await submitPost(guest, 'Post denunciado duas vezes');
    expect((await staffPost(`${id}/approve`)).status).toBe(200);
    const before = (await bellOf('Nova denúncia em post de hóspede')).length;
    for (const ip of ['hooks-dedupe-a', 'hooks-dedupe-b']) {
      expect((await context.request({ method: 'POST', path: `/v1/content/public/posts/${id}/reports`, ip, body: { reason: 'Conteúdo impróprio' } })).status).toBe(202);
    }
    expect(await bellOf('Nova denúncia em post de hóspede')).toHaveLength(before + 1);
  });

  test('editing a published post twice notifies once for the revision kind', async () => {
    const guest = await newGuest();
    const id = await submitPost(guest, 'Post editado duas vezes');
    expect((await staffPost(`${id}/approve`)).status).toBe(200);
    const title = 'Edição de post aguardando aprovação';
    const before = (await bellOf(title)).length;
    for (const body of ['Primeira edição.', 'Segunda edição.']) {
      expect((await context.request({ method: 'PATCH', path: `${POSTS_PATH}/${id}`, headers: { cookie: guest.cookie }, ip: `hooks-author-${counter}`, body: { body } })).status).toBe(200);
    }
    expect(await bellOf(title)).toHaveLength(before + 1);
  });
});

describe('T3.3 guest e-mails and audit trail', () => {
  test('approval sends one e-mail to the author, with the post link, and records the audit event with origin panel', async () => {
    const guest = await newGuest();
    const id = await submitPost(guest, 'Fim de semana no chalé');
    expect((await staffPost(`${id}/approve`)).status).toBe(200);
    const mail = await waitForMail((candidate) => candidate.toAddress === guest.email && candidate.subject === markedSubject('Seu post foi publicado'));
    expect(mail.html).toContain('Fim de semana no chalé');
    expect(mail.html).toContain('Maria');
    expect(mail.html).toContain('/novidades/');
    await settleMail();
    expect((await listOutbox()).filter((candidate) => candidate.toAddress === guest.email && candidate.subject === markedSubject('Seu post foi publicado'))).toHaveLength(1);
    const [audit] = await database.select().from(auditEvents).where(and(eq(auditEvents.targetId, id), eq(auditEvents.action, COMMUNITY_REVIEW_AUDIT_ACTION)));
    expect(audit).toMatchObject({ tenantId, actorKind: 'staff', targetKind: 'content_post' });
    expect(audit?.actorId).toBeTruthy();
    expect(audit?.metadata).toMatchObject({ decision: 'approved', statusBefore: 'pending_review', statusAfter: 'published', origin: 'panel' });
  });

  test('rejection e-mails the note escaped, links to the guest stories and audits the status change', async () => {
    const guest = await newGuest();
    const id = await submitPost(guest, 'Post que será recusado');
    expect((await staffPost(`${id}/reject`, { note: NOTE_WITH_MARKUP })).status).toBe(200);
    const mail = await waitForMail((candidate) => candidate.toAddress === guest.email && candidate.subject === markedSubject('Uma atualização sobre o seu post'));
    expect(mail.html).not.toContain('<script>alert(1)</script>');
    expect(mail.html).toContain('&lt;script&gt;');
    expect(mail.html).toContain('revise');
    expect(mail.html).toContain('aba=historias');
    expect(mail.html).toContain('Seu post não foi publicado');
    await settleMail();
    expect((await listOutbox()).filter((candidate) => candidate.toAddress === guest.email && candidate.subject === markedSubject('Uma atualização sobre o seu post'))).toHaveLength(1);
    const [audit] = await database.select().from(auditEvents).where(and(eq(auditEvents.targetId, id), eq(auditEvents.action, COMMUNITY_REVIEW_AUDIT_ACTION)));
    expect(audit?.metadata).toMatchObject({ decision: 'rejected', target: 'post', origin: 'panel' });
    expect(JSON.stringify(audit?.metadata)).not.toContain('script');
  });

  test('unpublishing uses the rejected model with the removal wording', async () => {
    const guest = await newGuest();
    const id = await submitPost(guest, 'Post que sai do ar');
    expect((await staffPost(`${id}/approve`)).status).toBe(200);
    await waitForMail((candidate) => candidate.toAddress === guest.email && candidate.subject === markedSubject('Seu post foi publicado'));
    expect((await staffPost(`${id}/unpublish-community`, { note: 'Fora do tema do blog.' })).status).toBe(200);
    const mail = await waitForMail((candidate) => candidate.toAddress === guest.email && candidate.subject === markedSubject('Uma atualização sobre o seu post'));
    expect(mail.html).toContain('Seu post foi retirado do ar');
    expect(mail.html).toContain('Fora do tema do blog.');
  });

  test('an author without an e-mail gets no message and the review still succeeds', async () => {
    const guest = await newGuest();
    await database.update(guestAccounts).set({ email: null }).where(eq(guestAccounts.id, guest.accountId));
    const id = await submitPost(guest, 'Sem e-mail');
    expect((await staffPost(`${id}/approve`)).status).toBe(200);
    await settleMail();
    expect((await listOutbox()).filter((candidate) => candidate.html.includes('Sem e-mail'))).toHaveLength(0);
  });
});
