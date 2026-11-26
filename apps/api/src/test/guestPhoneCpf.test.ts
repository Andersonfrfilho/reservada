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
import { createTestContext, dataOf, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

const SLUG = environment.DEFAULT_TENANT_SLUG;
const GENERIC_ERROR = 'Telefone ou CPF não conferem';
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

const login = (identity: { phone: string; cpf: string; ip: string }) => context.request({
  method: 'POST', path: `/v1/public/${SLUG}/guests/login`, ip: identity.ip, body: { phone: identity.phone, cpf: identity.cpf },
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
    const response = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests`, ip: identity.ip, body: { name: 'Fictício', phone: identity.phone, cpf: '11111111111' } });
    expect(response.status).toBe(400);
  });
});

describe('reservation creates and links the guest account', () => {
  test('first request creates the account, signs in and lists the reservation; the CPF is stored only hashed', async () => {
    const identity = nextIdentity();
    const created = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: identity.ip, body: requestBody(identity) });
    expect(created.status).toBe(201);
    const cookie = cookieOf(created);
    expect(cookie).toContain(GUEST_SESSION_COOKIE);
    const mine = dataOf<{ code: string }[]>((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/guests/me/reservations`, headers: { cookie } })).body);
    expect(mine).toHaveLength(1);
    const me = dataOf<{ email: string | null; cpfMasked: string; phone: string }>((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/guests/me`, headers: { cookie } })).body);
    expect(me.email).toBeNull();
    expect(me.cpfMasked).toBe(`***.***.**${identity.cpf.slice(8, 9)}-${identity.cpf.slice(9)}`);
    const [row] = await database.select().from(guestAccounts).where(eq(guestAccounts.phone, me.phone));
    expect(JSON.stringify(row)).not.toContain(identity.cpf);
    expect(row?.cpfHash).toBe(hashGuestCpf({ pepper: environment.GUEST_IDENTITY_PEPPER ?? '', phone: me.phone, cpfDigits: identity.cpf }));
    expect(row?.cpfLastDigits).toBe(identity.cpf.slice(-3));
  });

  test('a second request with the same phone + CPF links to the same account (also without the ninth digit)', async () => {
    const identity = nextIdentity();
    const first = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: identity.ip, body: requestBody(identity) });
    const withoutNinth = { ...identity, phone: '(00) 8888-' + identity.phone.slice(-4) };
    const second = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: identity.ip, body: requestBody(withoutNinth, { checkIn: '2031-03-10', checkOut: '2031-03-12' }) });
    expect(second.status).toBe(201);
    const list = dataOf<unknown[]>((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/guests/me/reservations`, headers: { cookie: cookieOf(second) } })).body);
    expect(list).toHaveLength(2);
    expect(cookieOf(first)).not.toBe('');
  });

  test('same phone with another CPF is rejected without creating anything or revealing more than "use the login"', async () => {
    const identity = nextIdentity();
    await context.request({ method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: identity.ip, body: requestBody(identity) });
    const other = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: identity.ip, body: requestBody({ ...identity, cpf: buildValidCpf(9999) }) });
    expect(other.status).toBe(409);
    expect(cookieOf(other)).toBe('');
    expect(JSON.stringify(other.body)).not.toContain(identity.cpf);
  });

  test('e-mail is optional and the CPF is required for a visitor', async () => {
    const identity = nextIdentity();
    const noCpf = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: identity.ip, body: requestBody(identity, { guestCpf: undefined }) });
    expect(noCpf.status).toBe(400);
    const emptyEmail = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: identity.ip, body: requestBody(identity, { guestEmail: '' }) });
    expect(emptyEmail.status).toBe(201);
  });
});

describe('phone + CPF login', () => {
  test('succeeds with the right pair and shows only the guest own data', async () => {
    const identity = nextIdentity();
    await context.request({ method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: identity.ip, body: requestBody(identity) });
    const other = nextIdentity();
    await context.request({ method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: other.ip, body: requestBody(other) });
    const response = await login(identity);
    expect(response.status).toBe(200);
    const list = dataOf<unknown[]>((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/guests/me/reservations`, headers: { cookie: cookieOf(response) } })).body);
    expect(list).toHaveLength(1);
  });

  test('wrong CPF, unknown phone and malformed phone give the same generic answer (no enumeration)', async () => {
    const identity = nextIdentity();
    await context.request({ method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: identity.ip, body: requestBody(identity) });
    const wrongCpf = await login({ ...identity, cpf: buildValidCpf(8888), ip: 'enum-1' });
    const unknownPhone = await login({ phone: '(00) 97777-0000', cpf: buildValidCpf(8888), ip: 'enum-2' });
    const malformed = await login({ phone: 'abc', cpf: 'xyz', ip: 'enum-3' });
    for (const response of [wrongCpf, unknownPhone, malformed]) {
      expect(response.status).toBe(401);
      expect((response.body['error'] as { message: string; code: string }).message).toBe(GENERIC_ERROR);
    }
    expect(wrongCpf.body).toEqual(unknownPhone.body);
  });

  test('five failures lock an existing and an unknown phone alike, and the right CPF stays refused while locked', async () => {
    const identity = nextIdentity();
    await context.request({ method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: identity.ip, body: requestBody(identity) });
    const unknown = { phone: '(00) 96666-0001', cpf: buildValidCpf(7777) };
    const outcomes: number[][] = [[], []];
    for (let attempt = 0; attempt < 6; attempt += 1) {
      outcomes[0]?.push((await login({ ...identity, cpf: buildValidCpf(6666), ip: `lock-a-${attempt}` })).status);
      outcomes[1]?.push((await login({ ...unknown, ip: `lock-b-${attempt}` })).status);
    }
    expect(outcomes[0]).toEqual(outcomes[1]);
    expect(outcomes[0]?.slice(0, 4)).toEqual([401, 401, 401, 401]);
    expect(outcomes[0]?.[4]).toBe(429);
    expect((await login(identity)).status).toBe(429);
  });

  test('per-IP limiter answers 429 on a flood of attempts', async () => {
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 14; attempt += 1) statuses.push((await login({ phone: '(00) 95555-0001', cpf: buildValidCpf(5), ip: 'flood-ip' })).status);
    expect(statuses).toContain(429);
  });
});

describe('no PII in logs', () => {
  test('phone and CPF never reach the log sink during request, login and failure', async () => {
    const lines: string[] = [];
    setLogSink((line) => lines.push(line));
    const identity = nextIdentity();
    await context.request({ method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: identity.ip, body: requestBody(identity) });
    await login(identity);
    await login({ ...identity, cpf: buildValidCpf(4242), ip: 'log-1' });
    await context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests/login`, ip: 'log-2', body: { phone: identity.phone, cpf: '123' } });
    const output = lines.join('\n');
    expect(output).not.toContain(identity.cpf);
    expect(output).not.toContain(identity.phone.replace(/\D/g, ''));
    expect(output).not.toContain(buildValidCpf(4242));
    setLogSink(undefined);
  });
});
