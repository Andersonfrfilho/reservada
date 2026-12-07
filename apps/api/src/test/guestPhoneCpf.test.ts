// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { guestAccounts } from '@/infra/database/schema';
import { hashGuestCpf } from '@/modules/guests/guestIdentity';
import { GUEST_SESSION_COOKIE } from '@/modules/guests/guests.service';
import { setLogSink } from '@/shared/logging/logger';
import { isValidCpf, maskCpfFromLastDigits, normalizeCpf } from '@/shared/text/cpf';

import { buildValidCpf } from './cpfFixture';
import { GUEST_TEST_PASSWORD, createTestContext, dataOf, guestSignUpBody, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

const SLUG = environment.DEFAULT_TENANT_SLUG;
let context: TestContext;
let counter = 0;

beforeAll(async () => {
  context = await createTestContext();
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
});

const cookieOf = (response: { headers: Headers }): string => (response.headers.get('set-cookie') ?? '').split(';')[0] ?? '';

function nextIdentity(): { phone: string; cpf: string; ip: string } {
  counter += 1;
  return { phone: `(00) 98888-${String(2000 + counter)}`, cpf: buildValidCpf(3000 + counter), ip: `phone-cpf-${counter}` };
}

function requestBody(identity: { phone: string; cpf: string }, extra: Record<string, unknown> = {}) {
  return {
    kind: 'lodging', guestName: 'Hóspede Fictício', guestPhone: identity.phone, guestCpf: identity.cpf, checkIn: '2031-02-10', checkOut: '2031-02-12',
    guests: 2, notes: '', acceptsPrivacy: true, ...extra,
  };
}

const PASSWORD = GUEST_TEST_PASSWORD;
const GENERIC_LOGIN_ERROR = 'E-mail, telefone ou senha não conferem';
const login = (identity: { phone: string; ip: string }, password = PASSWORD) => context.request({
  method: 'POST', path: `/v1/public/${SLUG}/guests/login`, ip: identity.ip, body: { identifier: identity.phone, password },
});
// An account born from a reservation has no password: the CPF is asked once and the password is created.
const setupPassword = (identity: { phone: string; cpf: string; ip: string }, email = `${identity.phone.replace(/\D/g, '')}@exemplo.test`) => context.request({
  method: 'POST', path: `/v1/public/${SLUG}/guests/password-setup`, ip: identity.ip, body: { phone: identity.phone, cpf: identity.cpf, password: PASSWORD, email },
});

describe('CPF validation', () => {
  test('accepts valid check digits with or without mask and rejects the rest', () => {
    const cpf = buildValidCpf(1);
    expect(isValidCpf(cpf)).toBe(true);
    expect(isValidCpf(`${cpf.slice(0, 3)}.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-${cpf.slice(9)}`)).toBe(true);
    expect(isValidCpf(`${cpf.slice(0, 10)}${(Number(cpf[10]) + 1) % 10}`)).toBe(false);
    expect(isValidCpf('00000000000')).toBe(false);
    expect(isValidCpf('123')).toBe(false);
    expect(normalizeCpf('123.456.789-09')).toBe('12345678909');
    expect(maskCpfFromLastDigits('901')).toBe('***.***.**9-01');
  });

  test('the API rejects an invalid CPF with 400', async () => {
    const identity = nextIdentity();
    const response = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests`, ip: identity.ip, body: guestSignUpBody({ phone: identity.phone, cpf: '11111111111' }) });
    expect(response.status).toBe(400);
  });
});

describe('reservation links the guest account without signing anyone in', () => {
  test('first request creates a passwordless account and no session; the CPF is stored only hashed; the password setup opens the account with the reservation', async () => {
    const identity = nextIdentity();
    const created = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: identity.ip, body: requestBody(identity) });
    expect(created.status).toBe(201);
    expect(cookieOf(created)).toBe('');
    const opened = await setupPassword(identity);
    expect(opened.status).toBe(200);
    const cookie = cookieOf(opened);
    expect(cookie).toContain(GUEST_SESSION_COOKIE);
    const mine = dataOf<{ code: string }[]>((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/guests/me/reservations`, headers: { cookie } })).body);
    expect(mine).toHaveLength(1);
    const me = dataOf<{ email: string | null; emailVerified: boolean; hasPassword: boolean; cpfMasked: string; phone: string }>((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/guests/me`, headers: { cookie } })).body);
    expect(me.hasPassword).toBe(true);
    expect(me.emailVerified).toBe(false);
    expect(me.cpfMasked).toBe(`***.***.**${identity.cpf.slice(8, 9)}-${identity.cpf.slice(9)}`);
    const [row] = await database.select().from(guestAccounts).where(eq(guestAccounts.phone, me.phone));
    expect(JSON.stringify(row)).not.toContain(identity.cpf);
    expect(JSON.stringify(row)).not.toContain(PASSWORD);
    expect(row?.cpfHash).toBe(hashGuestCpf({ pepper: environment.GUEST_IDENTITY_PEPPER ?? '', phone: me.phone, cpfDigits: identity.cpf }));
    expect(row?.passwordHash).toStartWith('$argon2');
  });

  test('a second request with the same phone + CPF links to the same account (also without the ninth digit)', async () => {
    const identity = nextIdentity();
    await context.request({ method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: identity.ip, body: requestBody(identity) });
    const withoutNinth = { ...identity, phone: '(00) 8888-' + identity.phone.slice(-4) };
    const second = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: identity.ip, body: requestBody(withoutNinth, { checkIn: '2031-03-10', checkOut: '2031-03-12' }) });
    expect(second.status).toBe(201);
    const cookie = cookieOf(await setupPassword(identity));
    const list = dataOf<unknown[]>((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/guests/me/reservations`, headers: { cookie } })).body);
    expect(list).toHaveLength(2);
  });

  test('same phone with another CPF is rejected without creating anything or revealing more than "use the login"', async () => {
    const identity = nextIdentity();
    await context.request({ method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: identity.ip, body: requestBody(identity) });
    const other = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: identity.ip, body: requestBody({ ...identity, cpf: buildValidCpf(9999) }) });
    expect(other.status).toBe(409);
    expect(cookieOf(other)).toBe('');
    expect(JSON.stringify(other.body)).not.toContain(identity.cpf);
  });

  test('an e-mail that already belongs to another account answers like the phone/CPF conflict, never 500', async () => {
    const first = nextIdentity();
    const second = nextIdentity();
    const sharedEmail = `compartilhado-${first.ip}@exemplo.test`;
    const created = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: first.ip, body: requestBody(first, { guestEmail: sharedEmail }) });
    expect(created.status).toBe(201);
    const phoneConflict = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: first.ip, body: requestBody({ ...first, cpf: buildValidCpf(9998) }) });
    const emailConflict = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: second.ip, body: requestBody(second, { guestEmail: sharedEmail }) });
    expect(emailConflict.status).toBe(409);
    expect(emailConflict.status).toBe(phoneConflict.status);
    expect(emailConflict.body).toEqual(phoneConflict.body);
    expect(JSON.stringify(emailConflict.body)).toContain('GUEST_IDENTITY_CONFLICT');
    expect(JSON.stringify(emailConflict.body)).not.toContain('Este telefone');
    expect(cookieOf(emailConflict)).toBe('');
  });

  test('e-mail is optional and the CPF is required for a visitor', async () => {
    const identity = nextIdentity();
    const noCpf = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: identity.ip, body: requestBody(identity, { guestCpf: undefined }) });
    expect(noCpf.status).toBe(400);
    const emptyEmail = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: identity.ip, body: requestBody(identity, { guestEmail: '' }) });
    expect(emptyEmail.status).toBe(201);
  });
});

describe('older accounts: the CPF is asked once to create the password', () => {
  test('phone login of a passwordless account asks for the setup; after it only the password works', async () => {
    const identity = nextIdentity();
    await context.request({ method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: identity.ip, body: requestBody(identity) });
    const asked = await login(identity);
    expect(asked.status).toBe(401);
    expect((asked.body['error'] as { code: string }).code).toBe('GUEST_PASSWORD_SETUP_REQUIRED');
    const wrongCpf = await setupPassword({ ...identity, cpf: buildValidCpf(6001) });
    expect(wrongCpf.status).toBe(401);
    expect((await setupPassword(identity)).status).toBe(200);
    expect((await setupPassword(identity)).status).toBe(401);
    expect((await login(identity)).status).toBe(200);
    expect((await login(identity, 'outra-senha-qualquer')).status).toBe(401);
  });

  test('e-mail login of a passwordless account also asks for the setup instead of "does not match"', async () => {
    const identity = nextIdentity();
    const email = `sem-senha-${identity.phone.replace(/\D/g, '')}@exemplo.test`;
    const booked = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: identity.ip, body: requestBody(identity, { guestEmail: email }) });
    expect(booked.status).toBe(201);
    const asked = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests/login`, ip: identity.ip, body: { identifier: email, password: PASSWORD } });
    expect(asked.status).toBe(401);
    expect((asked.body['error'] as { code: string }).code).toBe('GUEST_PASSWORD_SETUP_REQUIRED');
  });

  test('the setup refuses a weak password and an e-mail that belongs to another account', async () => {
    const first = nextIdentity();
    const second = nextIdentity();
    await context.request({ method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: first.ip, body: requestBody(first) });
    await context.request({ method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: second.ip, body: requestBody(second) });
    const weak = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests/password-setup`, ip: first.ip, body: { phone: first.phone, cpf: first.cpf, password: 'senha123', email: 'a@exemplo.test' } });
    expect(weak.status).toBe(400);
    expect((await setupPassword(first, 'compartilhado@exemplo.test')).status).toBe(200);
    expect((await setupPassword(second, 'compartilhado@exemplo.test')).status).toBe(409);
  });
});

describe('password login', () => {
  test('succeeds by phone or by e-mail and shows only the guest own data', async () => {
    const identity = nextIdentity();
    await context.request({ method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: identity.ip, body: requestBody(identity) });
    const other = nextIdentity();
    await context.request({ method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: other.ip, body: requestBody(other) });
    await setupPassword(identity, 'login-por-email@exemplo.test');
    const byPhone = await login(identity);
    const byEmail = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests/login`, ip: identity.ip, body: { identifier: 'Login-Por-Email@exemplo.test', password: PASSWORD } });
    expect(byPhone.status).toBe(200);
    expect(byEmail.status).toBe(200);
    const list = dataOf<unknown[]>((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/guests/me/reservations`, headers: { cookie: cookieOf(byEmail) } })).body);
    expect(list).toHaveLength(1);
  });

  test('wrong password, unknown phone, unknown e-mail and malformed input give the same generic answer (no enumeration)', async () => {
    const identity = nextIdentity();
    await context.request({ method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: identity.ip, body: requestBody(identity) });
    await setupPassword(identity);
    const wrong = await login({ ...identity, ip: 'enum-1' }, 'senha-errada-1');
    const unknownPhone = await login({ phone: '(00) 97777-0000', ip: 'enum-2' }, 'senha-errada-1');
    const unknownEmail = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests/login`, ip: 'enum-4', body: { identifier: 'ninguem@exemplo.test', password: 'senha-errada-1' } });
    const malformed = await login({ phone: 'abc', ip: 'enum-3' }, 'x');
    for (const response of [wrong, unknownPhone, unknownEmail, malformed]) {
      expect(response.status).toBe(401);
      expect((response.body['error'] as { message: string; code: string }).message).toBe(GENERIC_LOGIN_ERROR);
    }
    expect(wrong.body).toEqual(unknownPhone.body);
  });

  test('five failures lock an existing and an unknown phone alike, and the right password stays refused while locked', async () => {
    const identity = nextIdentity();
    await context.request({ method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: identity.ip, body: requestBody(identity) });
    await setupPassword(identity);
    const unknown = { phone: '(00) 96666-0001' };
    const outcomes: number[][] = [[], []];
    for (let attempt = 0; attempt < 6; attempt += 1) {
      outcomes[0]?.push((await login({ ...identity, ip: `lock-a-${attempt}` }, 'senha-errada-2')).status);
      outcomes[1]?.push((await login({ ...unknown, ip: `lock-b-${attempt}` }, 'senha-errada-2')).status);
    }
    expect(outcomes[0]).toEqual(outcomes[1]);
    expect(outcomes[0]?.slice(0, 4)).toEqual([401, 401, 401, 401]);
    expect(outcomes[0]?.[4]).toBe(429);
    expect((await login(identity)).status).toBe(429);
  });

  test('per-IP limiter answers 429 on a flood of attempts', async () => {
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 14; attempt += 1) statuses.push((await login({ phone: '(00) 95555-0001', ip: 'flood-ip' }, 'x1234567')).status);
    expect(statuses).toContain(429);
  });
});

describe('no PII in logs', () => {
  test('phone, CPF and password never reach the log sink during request, setup, login and failure', async () => {
    const lines: string[] = [];
    setLogSink((line) => lines.push(line));
    const identity = nextIdentity();
    await context.request({ method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: identity.ip, body: requestBody(identity) });
    await setupPassword(identity);
    await login(identity);
    await login({ ...identity, ip: 'log-1' }, 'senha-errada-3');
    const output = lines.join('\n');
    expect(output).not.toContain(identity.cpf);
    expect(output).not.toContain(identity.phone.replace(/\D/g, ''));
    expect(output).not.toContain(PASSWORD);
    expect(output).not.toContain('senha-errada-3');
    setLogSink(undefined);
  });
});
