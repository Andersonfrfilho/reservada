// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { database } from '@/infra/database/connection';
import { auditEvents } from '@/infra/database/schema';
import { STAFF_REFRESH_COOKIE } from '@/modules/staff/staffUserModule';

import { settleMail, tokenOf, waitForMail } from './mailSupport';
import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

setDefaultTimeout(30_000);

const PASSWORD = 'primeira-senha-123';
let context: TestContext;
let ownerToken: string;
let counter = 0;

type Member = { readonly id: string; readonly email: string; readonly password: string; readonly token: string; readonly cookie: string };

function cookieOf(headers: Headers): string {
  const raw = headers.get('set-cookie') ?? '';
  const match = new RegExp(`${STAFF_REFRESH_COOKIE}=([^;]+)`).exec(raw);
  return match?.[1] ?? '';
}

async function createMember(role = 'manager'): Promise<Member> {
  counter += 1;
  const email = `conta${counter}@teste.local`;
  const created = await context.request({ method: 'POST', path: '/v1/staff', token: ownerToken, body: { name: `Conta Teste ${counter}`, email, password: PASSWORD, role } });
  expect(created.status).toBe(201);
  const session = await login(email, PASSWORD);
  return { id: dataOf<{ id: string }>(created.body).id, email, password: PASSWORD, token: session.token, cookie: session.cookie };
}

async function login(email: string, password: string): Promise<{ status: number; token: string; cookie: string }> {
  const response = await context.request({ method: 'POST', path: '/v1/auth/login', body: { email, password }, ip: `account-${email}-${Math.random()}` });
  return { status: response.status, token: response.status === 200 ? dataOf<{ accessToken: string }>(response.body).accessToken : '', cookie: cookieOf(response.headers) };
}

function refresh(cookie: string) {
  return context.request({ method: 'POST', path: '/v1/auth/refresh', headers: { cookie: `${STAFF_REFRESH_COOKIE}=${cookie}` }, ip: `refresh-${Math.random()}` });
}

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
}, 60_000);

afterAll(async () => {
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

describe('own password', () => {
  test('a wrong current password is refused, the right one ends the other sessions and keeps this one', async () => {
    const member = await createMember();
    const other = await login(member.email, member.password);
    const refused = await context.request({ method: 'POST', path: '/v1/me/password', token: member.token, body: { currentPassword: 'errada-123', newPassword: 'segunda-senha-456' } });
    expect(refused.status).toBe(403);
    expect(refused.body['error']).toMatchObject({ code: 'CURRENT_PASSWORD_INVALID' });
    const weak = await context.request({ method: 'POST', path: '/v1/me/password', token: member.token, body: { currentPassword: member.password, newPassword: 'curta' } });
    expect(weak.status).toBe(400);
    const changed = await context.request({
      method: 'POST', path: '/v1/me/password', token: member.token, headers: { cookie: `${STAFF_REFRESH_COOKIE}=${member.cookie}` },
      body: { currentPassword: member.password, newPassword: 'segunda-senha-456' },
    });
    expect(changed.status).toBe(204);
    const keptCookie = cookieOf(changed.headers);
    expect(keptCookie).not.toBe('');
    expect((await refresh(other.cookie)).status).toBe(401);
    expect((await refresh(keptCookie)).status).toBe(200);
    expect((await login(member.email, member.password)).status).toBe(401);
    expect((await login(member.email, 'segunda-senha-456')).status).toBe(200);
    const audited = await database.select().from(auditEvents).where(eq(auditEvents.action, 'staff.password_changed'));
    expect(audited.some((event) => event.targetId === member.id)).toBe(true);
  });
});

describe('own e-mail', () => {
  test('the link goes to the new address, the account keeps the old one until it is opened, and the old address is told', async () => {
    const member = await createMember();
    const newEmail = `novo-${counter}@teste.local`;
    const refused = await context.request({ method: 'POST', path: '/v1/me/email/change', token: member.token, body: { currentPassword: 'errada-123', newEmail } });
    expect(refused.status).toBe(403);
    const taken = await context.request({ method: 'POST', path: '/v1/me/email/change', token: member.token, body: { currentPassword: member.password, newEmail: member.email } });
    expect([400, 409]).toContain(taken.status);
    expect((await context.request({ method: 'POST', path: '/v1/me/email/change', token: member.token, body: { currentPassword: member.password, newEmail } })).status).toBe(202);
    const mail = await waitForMail((captured) => captured.toAddress === newEmail);
    expect(mail.html).toContain('Confirme seu novo e-mail');
    expect((await login(member.email, member.password)).status).toBe(200);
    expect((await login(newEmail, member.password)).status).toBe(401);
    const confirmed = await context.request({ method: 'POST', path: '/v1/auth/email/confirm', body: { token: tokenOf(mail) }, ip: 'confirm-email' });
    expect(confirmed.status).toBe(204);
    expect((await context.request({ method: 'POST', path: '/v1/auth/email/confirm', body: { token: tokenOf(mail) }, ip: 'confirm-email' })).status).toBe(400);
    expect((await login(newEmail, member.password)).status).toBe(200);
    expect((await login(member.email, member.password)).status).toBe(401);
    const warning = await waitForMail((captured) => captured.toAddress === member.email && captured.html.includes('foi alterado'));
    expect(warning.html).not.toContain(newEmail);
    const account = await context.request({ method: 'GET', path: '/v1/me/account', token: (await login(newEmail, member.password)).token });
    expect(dataOf<{ email: string; isEmailVerified: boolean }>(account.body)).toMatchObject({ email: newEmail, isEmailVerified: true });
  });
});

describe('own phone', () => {
  test('needs the current password and a valid mobile, unique among the team; saved as not verified', async () => {
    const member = await createMember();
    const other = await createMember();
    const send = (token: string, phone: string, currentPassword = PASSWORD) => context.request({ method: 'POST', path: '/v1/me/phone', token, body: { currentPassword, phone } });
    expect((await send(member.token, '(00) 98888-7777', 'errada-123')).status).toBe(403);
    expect((await send(member.token, '123456789')).status).toBe(400);
    const saved = await send(member.token, '(11) 98888-7777');
    expect(saved.status).toBe(200);
    expect(dataOf<{ isPhoneVerified: boolean }>(saved.body).isPhoneVerified).toBe(false);
    expect((await send(other.token, '(11) 98888-7777')).status).toBe(409);
    const account = await context.request({ method: 'GET', path: '/v1/me/account', token: member.token });
    expect(dataOf<{ phone: string | null }>(account.body).phone).not.toBeNull();
  });
});

describe('assisted recovery', () => {
  test('the owner swaps the e-mail (the reset link goes to the new one, sessions end) and unlocks; nobody else can', async () => {
    const member = await createMember('front_desk');
    const newEmail = `recuperado-${counter}@teste.local`;
    expect((await context.request({ method: 'POST', path: `/v1/staff/${member.id}/recovery`, token: member.token, body: { unlock: true } })).status).toBe(403);
    expect((await context.request({ method: 'POST', path: `/v1/staff/${member.id}/recovery`, token: ownerToken, body: {} })).status).toBe(400);
    const recovered = await context.request({ method: 'POST', path: `/v1/staff/${member.id}/recovery`, token: ownerToken, body: { email: newEmail } });
    expect(recovered.status).toBe(200);
    expect(dataOf<{ email: string }>(recovered.body).email).toBe(newEmail);
    expect((await refresh(member.cookie)).status).toBe(401);
    const reset = await waitForMail((captured) => captured.toAddress === newEmail);
    const done = await context.request({ method: 'POST', path: '/v1/auth/password-reset/confirm', body: { token: tokenOf(reset), password: 'nova-senha-789' }, ip: 'recover-confirm' });
    expect(done.status).toBe(204);
    expect((await login(newEmail, 'nova-senha-789')).status).toBe(200);
    expect((await context.request({ method: 'POST', path: `/v1/staff/${member.id}/recovery`, token: ownerToken, body: { unlock: true } })).status).toBe(200);
    await settleMail();
    const audited = await database.select().from(auditEvents).where(eq(auditEvents.action, 'staff.recovered'));
    expect(audited.some((event) => event.targetId === member.id)).toBe(true);
    expect(JSON.stringify(audited.map((event) => event.metadata))).not.toContain(newEmail);
  });
});
