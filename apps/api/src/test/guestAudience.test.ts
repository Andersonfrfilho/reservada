// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

import { environment } from '@/config/environment';
import { GUEST_SESSION_COOKIE, GUEST_SESSION_COOKIE_PATH } from '@/modules/guests/guests.service';
import { STAFF_REFRESH_COOKIE, STAFF_REFRESH_COOKIE_PATH } from '@/modules/staff/staffUserModule';

import { buildValidCpf } from './cpfFixture';
import { GUEST_TEST_PASSWORD, createTestContext, guestSignUpBody, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

const SLUG = environment.DEFAULT_TENANT_SLUG;
const GUEST_PASSWORD = 'senha-forte-hospede';

let context: TestContext;

beforeAll(async () => {
  context = await createTestContext();
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
});

const setCookieOf = (response: { headers: Headers }): string => response.headers.get('set-cookie') ?? '';
const pairOf = (setCookie: string): string => setCookie.split(';')[0] ?? '';

async function registerGuest(seed: number): Promise<string> {
  const response = await context.request({
    method: 'POST', path: `/v1/public/${SLUG}/guests`, ip: `register-${seed}`,
    body: guestSignUpBody({ phone: `0099999${String(1000 + seed)}`, cpf: buildValidCpf(seed) }),
  });
  expect(response.status).toBe(201);
  return setCookieOf(response);
}

async function loginStaff(): Promise<{ accessToken: string; setCookie: string }> {
  const response = await context.request({
    method: 'POST', path: '/v1/auth/login', ip: `staff-${Math.random()}`,
    body: { email: environment.SEED_OWNER_EMAIL, password: environment.SEED_OWNER_PASSWORD },
  });
  expect(response.status).toBe(200);
  return { accessToken: (response.body['data'] as { accessToken: string }).accessToken, setCookie: setCookieOf(response) };
}

describe('T3.2 guest area stays apart from the staff', () => {
  test('staff and guest sessions use different cookies, names and paths, both HttpOnly', async () => {
    const guestCookie = await registerGuest(1);
    const staff = await loginStaff();
    expect(pairOf(guestCookie).split('=')[0]).toBe(GUEST_SESSION_COOKIE);
    expect(pairOf(staff.setCookie).split('=')[0]).toBe(STAFF_REFRESH_COOKIE);
    expect(GUEST_SESSION_COOKIE).not.toBe(STAFF_REFRESH_COOKIE);
    expect(guestCookie).toContain(`Path=${GUEST_SESSION_COOKIE_PATH}`);
    expect(staff.setCookie).toContain(`Path=${STAFF_REFRESH_COOKIE_PATH}`);
    expect(GUEST_SESSION_COOKIE_PATH.startsWith(STAFF_REFRESH_COOKIE_PATH)).toBe(false);
    expect(guestCookie).toContain('HttpOnly');
    expect(staff.setCookie).toContain('HttpOnly');
  });

  test('a guest session opens no staff route, even with the staff e-mail and as a staff refresh cookie', async () => {
    const guestCookie = pairOf(await registerGuest(2));
    const guestToken = guestCookie.split('=')[1] ?? '';
    for (const path of ['/v1/reservations', '/v1/staff', '/v1/conversations', '/v1/audit']) {
      expect((await context.request({ method: 'GET', path, headers: { cookie: guestCookie } })).status).toBe(401);
      expect((await context.request({ method: 'GET', path, token: guestToken })).status).toBe(401);
    }
    const asRefresh = await context.request({ method: 'POST', path: '/v1/auth/refresh', headers: { cookie: `${STAFF_REFRESH_COOKIE}=${guestToken}` } });
    expect(asRefresh.status).toBe(401);
    const staffLogin = await context.request({ method: 'POST', path: '/v1/auth/login', ip: 'guest-as-staff', body: { email: environment.SEED_OWNER_EMAIL, password: GUEST_PASSWORD } });
    expect(staffLogin.status).toBe(401);
  });

  test('a staff token or refresh cookie opens nothing in the guest area, and the guest area still serves its own session', async () => {
    const staff = await loginStaff();
    const me = `/v1/public/${SLUG}/guests/me`;
    expect((await context.request({ method: 'GET', path: me, token: staff.accessToken })).status).toBe(401);
    expect((await context.request({ method: 'GET', path: me, headers: { cookie: pairOf(staff.setCookie) } })).status).toBe(401);
    expect((await context.request({ method: 'GET', path: `${me}/reservations`, token: staff.accessToken })).status).toBe(401);
    const guestCookie = pairOf(await registerGuest(3));
    const own = await context.request({ method: 'GET', path: me, headers: { cookie: guestCookie } });
    expect(own.status).toBe(200);
    expect((own.body['data'] as { cpfMasked: string }).cpfMasked).toMatch(/^\*\*\*\.\*\*\*\.\*\*\d-\d\d$/);
  });

  test('five wrong passwords lock the guest login, even for the right password afterwards', async () => {
    await registerGuest(4);
    const phone = '00999991004';
    const attempt = (password: string) => context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests/login`, body: { identifier: phone, password }, ip: `lock-${Math.random()}` });
    for (let index = 0; index < 4; index += 1) expect((await attempt('Errada-0000-abc')).status).toBe(401);
    expect((await attempt('Errada-0000-abc')).status).toBe(429);
    const locked = await attempt(GUEST_TEST_PASSWORD);
    expect(locked.status).toBe(429);
    expect(setCookieOf(locked)).not.toContain(GUEST_SESSION_COOKIE);
  });
});
