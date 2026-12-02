// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { auditEvents, authTokens, guestAccounts } from '@/infra/database/schema';
import { AUTH_TOKEN_KIND } from '@/modules/mail/mail.constant';
import { AuthTokensService } from '@/modules/mail/authTokens.service';

import { buildValidCpf } from './cpfFixture';
import { settleMail, tokenOf, waitForMail, markedSubject } from './mailSupport';
import { GUEST_TEST_PASSWORD, createTestContext, dataOf, guestSignUpBody, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

setDefaultTimeout(30_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const NEW_PASSWORD = 'Outra-senha-2031';
let context: TestContext;
let counter = 0;

beforeAll(async () => {
  context = await createTestContext();
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
});

function nextGuest() {
  counter += 1;
  return { phone: `(00) 96666-${String(1000 + counter)}`, cpf: buildValidCpf(7000 + counter), ip: `account-mail-${counter}`, email: `conta${counter}@exemplo.test` };
}

async function signUp(guest: ReturnType<typeof nextGuest>) {
  const response = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests`, ip: guest.ip, body: guestSignUpBody(guest) });
  expect(response.status).toBe(201);
  return { response, cookie: (response.headers.get('set-cookie') ?? '').split(';')[0] ?? '' };
}

const post = (path: string, body: unknown, ip = 'account-mail-anon') => context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests/${path}`, ip, body });
const me = async (cookie: string) => context.request({ method: 'GET', path: `/v1/public/${SLUG}/guests/me`, headers: { cookie } });

describe('sign-up with e-mail and password', () => {
  test('creates the account with a hashed password, signs in and asks to confirm the e-mail', async () => {
    const guest = nextGuest();
    const { response, cookie } = await signUp(guest);
    expect(dataOf<{ emailVerified: boolean; hasPassword: boolean }>(response.body)).toMatchObject({ emailVerified: false, hasPassword: true });
    const [row] = await database.select().from(guestAccounts).where(eq(guestAccounts.email, guest.email));
    expect(row?.passwordHash).toStartWith('$argon2');
    expect(JSON.stringify(row)).not.toContain(GUEST_TEST_PASSWORD);
    expect(dataOf<{ email: string }>((await me(cookie)).body).email).toBe(guest.email);
    const mail = await waitForMail((candidate) => candidate.toAddress === guest.email && candidate.subject === markedSubject('Confirme seu e-mail'));
    expect(mail.html).toContain('Confirmar meu e-mail');
  });

  test('refuses weak passwords, a missing e-mail and an e-mail that already has an account', async () => {
    const guest = nextGuest();
    for (const password of ['curta', 'senha123', '11111111', guest.phone.replace(/\D/g, '').slice(-9)]) {
      const response = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests`, ip: guest.ip, body: { ...guestSignUpBody(guest), password } });
      expect(response.status).toBe(400);
    }
    const noEmail = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests`, ip: guest.ip, body: { ...guestSignUpBody(guest), email: undefined } });
    expect(noEmail.status).toBe(400);
    await signUp(guest);
    const other = nextGuest();
    const taken = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests`, ip: other.ip, body: guestSignUpBody({ ...other, email: guest.email }) });
    expect(taken.status).toBe(409);
    const again = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests`, ip: guest.ip, body: guestSignUpBody({ ...guest, email: `novo-${guest.email}` }) });
    expect(again.status).toBe(409);
  });
});

describe('e-mail confirmation link', () => {
  test('works once: it confirms, then the same link answers like an unknown one', async () => {
    const guest = nextGuest();
    const { cookie } = await signUp(guest);
    const mail = await waitForMail((candidate) => candidate.toAddress === guest.email && candidate.subject === markedSubject('Confirme seu e-mail'));
    const token = tokenOf(mail);
    expect((await post('email/confirm', { token })).status).toBe(204);
    expect(dataOf<{ emailVerified: boolean }>((await me(cookie)).body).emailVerified).toBe(true);
    const reused = await post('email/confirm', { token });
    const unknown = await post('email/confirm', { token: 'x'.repeat(43) });
    expect(reused.status).toBe(400);
    expect(reused.body).toEqual(unknown.body);
  });

  test('an expired link does not confirm anything', async () => {
    const guest = nextGuest();
    await signUp(guest);
    const [row] = await database.select().from(guestAccounts).where(eq(guestAccounts.email, guest.email));
    const tokens = new AuthTokensService(database);
    const expired = await tokens.issue({ tenantId: row?.tenantId ?? '', kind: AUTH_TOKEN_KIND.GUEST_EMAIL_CONFIRMATION, subjectId: row?.id ?? '', ttlSeconds: -1 });
    expect((await post('email/confirm', { token: expired })).status).toBe(400);
    const [after] = await database.select().from(guestAccounts).where(eq(guestAccounts.id, row?.id ?? ''));
    expect(after?.emailVerifiedAt).toBeNull();
  });

  test('a new link replaces the previous one and the link of another kind is not accepted', async () => {
    const guest = nextGuest();
    const { cookie } = await signUp(guest);
    await waitForMail((candidate) => candidate.toAddress === guest.email && candidate.subject === markedSubject('Confirme seu e-mail'));
    const [row] = await database.select().from(guestAccounts).where(eq(guestAccounts.email, guest.email));
    const tokens = new AuthTokensService(database);
    const first = await tokens.issue({ tenantId: row?.tenantId ?? '', kind: AUTH_TOKEN_KIND.GUEST_EMAIL_CONFIRMATION, subjectId: row?.id ?? '', ttlSeconds: 600 });
    const second = await tokens.issue({ tenantId: row?.tenantId ?? '', kind: AUTH_TOKEN_KIND.GUEST_EMAIL_CONFIRMATION, subjectId: row?.id ?? '', ttlSeconds: 600 });
    expect((await post('email/confirm', { token: first })).status).toBe(400);
    const resetToken = await tokens.issue({ tenantId: row?.tenantId ?? '', kind: AUTH_TOKEN_KIND.GUEST_PASSWORD_RESET, subjectId: row?.id ?? '', ttlSeconds: 600 });
    expect((await post('email/confirm', { token: resetToken })).status).toBe(400);
    expect((await post('email/confirm', { token: second })).status).toBe(204);
    expect(dataOf<{ emailVerified: boolean }>((await me(cookie)).body).emailVerified).toBe(true);
  });
});

describe('password recovery by e-mail', () => {
  test('known and unknown e-mails get the same answer; only the known one receives a link', async () => {
    const guest = nextGuest();
    await signUp(guest);
    const known = await post('password-reset/request', { email: guest.email }, 'reset-ip-1');
    const unknown = await post('password-reset/request', { email: `ninguem-${counter}@exemplo.test` }, 'reset-ip-2');
    expect(known.status).toBe(202);
    expect(unknown.status).toBe(202);
    expect(known.body).toEqual(unknown.body);
    await waitForMail((candidate) => candidate.toAddress === guest.email && candidate.subject === markedSubject('Redefinição de senha'));
    await settleMail();
    const [stranger] = await database.select().from(guestAccounts).where(eq(guestAccounts.email, `ninguem-${counter}@exemplo.test`));
    expect(stranger).toBeUndefined();
  });

  test('the link sets a new password once, ends the open sessions and the old password stops working', async () => {
    const guest = nextGuest();
    const { cookie } = await signUp(guest);
    await post('password-reset/request', { email: guest.email }, 'reset-ip-3');
    const mail = await waitForMail((candidate) => candidate.toAddress === guest.email && candidate.subject === markedSubject('Redefinição de senha'));
    const token = tokenOf(mail);
    const weak = await post('password-reset/confirm', { token, password: 'senha123' });
    expect(weak.status).toBe(400);
    expect((await post('password-reset/confirm', { token, password: NEW_PASSWORD })).status).toBe(204);
    expect((await post('password-reset/confirm', { token, password: NEW_PASSWORD })).status).toBe(400);
    expect((await me(cookie)).status).toBe(401);
    expect((await post('login', { identifier: guest.email, password: GUEST_TEST_PASSWORD }, guest.ip)).status).toBe(401);
    const logged = await post('login', { identifier: guest.email, password: NEW_PASSWORD }, guest.ip);
    expect(logged.status).toBe(200);
    expect(dataOf<{ emailVerified: boolean }>(logged.body).emailVerified).toBe(true);
  });

  test('the reset link also lifts a lockout', async () => {
    const guest = nextGuest();
    await signUp(guest);
    for (let attempt = 0; attempt < 5; attempt += 1) await post('login', { identifier: guest.email, password: 'Errada-0000-abc' }, `lift-${attempt}-${guest.ip}`);
    expect((await post('login', { identifier: guest.email, password: GUEST_TEST_PASSWORD }, guest.ip)).status).toBe(429);
    await post('password-reset/request', { email: guest.email }, 'reset-ip-4');
    const mail = await waitForMail((candidate) => candidate.toAddress === guest.email && candidate.subject === markedSubject('Redefinição de senha'));
    expect((await post('password-reset/confirm', { token: tokenOf(mail), password: NEW_PASSWORD })).status).toBe(204);
    expect((await post('login', { identifier: guest.email, password: NEW_PASSWORD }, guest.ip)).status).toBe(200);
  });

  test('tokens are stored only as a hash', async () => {
    const guest = nextGuest();
    await signUp(guest);
    const mail = await waitForMail((candidate) => candidate.toAddress === guest.email && candidate.subject === markedSubject('Confirme seu e-mail'));
    const token = tokenOf(mail);
    expect(JSON.stringify(await database.select().from(authTokens))).not.toContain(token);
  });
});

describe('login by e-mail', () => {
  test('five wrong passwords lock the e-mail, the audit trail keeps it masked and the owner is warned by e-mail', async () => {
    const guest = nextGuest();
    await signUp(guest);
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 5; attempt += 1) statuses.push((await post('login', { identifier: guest.email.toUpperCase(), password: 'Errada-0000-abc' }, `mail-lock-${attempt}-${guest.ip}`)).status);
    expect(statuses).toEqual([401, 401, 401, 401, 429]);
    expect((await post('login', { identifier: guest.email, password: GUEST_TEST_PASSWORD }, guest.ip)).status).toBe(429);
    const events = await database.select().from(auditEvents).where(eq(auditEvents.action, 'guest.locked'));
    expect(JSON.stringify(events)).not.toContain(guest.email);
    const alert = await waitForMail((candidate) => candidate.toAddress === environment.SEED_OWNER_EMAIL && candidate.subject.startsWith(markedSubject('Acesso bloqueado')));
    expect(alert.html).not.toContain(guest.email);
  });

  test('unknown and known e-mails answer identically while failing', async () => {
    const guest = nextGuest();
    await signUp(guest);
    const known = await post('login', { identifier: guest.email, password: 'Errada-0000-abc' }, 'enum-mail-1');
    const unknown = await post('login', { identifier: `fantasma${counter}@exemplo.test`, password: 'Errada-0000-abc' }, 'enum-mail-2');
    expect(known.status).toBe(401);
    expect(known.body).toEqual(unknown.body);
  });
});
