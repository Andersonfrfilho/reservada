// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { auditEvents, loginLockouts } from '@/infra/database/schema';
import { AUTH_CEILING, PUBLIC_CEILING, createRouter } from '@/infra/http/router';
import { defineRoute, ROUTE_AUTH } from '@/infra/http/http.types';
import { GuestsService } from '@/modules/guests/guests.service';
import { LOCKOUT_SCOPE, LoginLockoutService } from '@/modules/security/loginLockout.service';
import { setLogSink } from '@/shared/logging/logger';

import { canonicalGuestPhone } from '@/modules/guests/guestIdentity';

import { buildValidCpf } from './cpfFixture';
import { GUEST_TEST_PASSWORD, createTestContext, dataOf, guestSignUpBody, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

const SLUG = environment.DEFAULT_TENANT_SLUG;
const GUEST_MESSAGE = 'E-mail, telefone ou senha não conferem';
let context: TestContext;
let ownerToken = '';
let counter = 0;

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
});

function nextGuest() {
  counter += 1;
  return { phone: `(00) 97777-${String(1000 + counter)}`, cpf: buildValidCpf(500 + counter), wrongCpf: buildValidCpf(900 + counter), password: GUEST_TEST_PASSWORD, wrongPassword: 'Errada-9999-xyz' };
}

let ipCounter = 0;
const guestLogin = (params: { phone: string; password: string }) => {
  ipCounter += 1;
  return context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests/login`, ip: `lockout-ip-${ipCounter}`, body: { identifier: params.phone, password: params.password } });
};
const registerGuest = async (guest: { phone: string; cpf: string }) => {
  ipCounter += 1;
  return context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests`, ip: `lockout-ip-${ipCounter}`, body: guestSignUpBody({ name: 'Fictício', phone: guest.phone, cpf: guest.cpf }) });
};
const guestLockout = () => new LoginLockoutService(database, environment.GUEST_IDENTITY_PEPPER ?? '');
const tenantId = async () => (await context.application.services.tenantsService.findBySlug(SLUG)).id;

async function failGuest(params: { phone: string; wrongPassword: string; times: number }): Promise<number[]> {
  const statuses: number[] = [];
  for (let index = 0; index < params.times; index += 1) statuses.push((await guestLogin({ phone: params.phone, password: params.wrongPassword })).status);
  return statuses;
}

describe('guest login lockout', () => {
  test('first lock lasts 15 min, the next round 30 min, and Retry-After says so', async () => {
    const guest = nextGuest();
    await registerGuest(guest);
    const first = await failGuest({ phone: guest.phone, wrongPassword: guest.wrongPassword, times: 5 });
    expect(first).toEqual([401, 401, 401, 401, 429]);
    const locked = await guestLogin({ phone: guest.phone, password: guest.password });
    expect(locked.status).toBe(429);
    expect(Number(locked.headers.get('retry-after'))).toBeGreaterThan(14 * 60);
    expect(Number(locked.headers.get('retry-after'))).toBeLessThanOrEqual(15 * 60);
    expect((locked.body['error'] as { message: string }).message).toMatch(/Muitas tentativas\. Tente de novo em 1[45] min\./);

    await database.update(loginLockouts).set({ lockedUntil: new Date(Date.now() - 1000) }).where(eq(loginLockouts.scope, LOCKOUT_SCOPE.GUEST));
    const second = await failGuest({ phone: guest.phone, wrongPassword: guest.wrongPassword, times: 5 });
    expect(second.at(-1)).toBe(429);
    const stillLocked = await guestLogin({ phone: guest.phone, password: guest.password });
    expect(Number(stillLocked.headers.get('retry-after'))).toBeGreaterThan(29 * 60);
  });

  test('a successful login resets the counter', async () => {
    const guest = nextGuest();
    await registerGuest(guest);
    expect(await failGuest({ phone: guest.phone, wrongPassword: guest.wrongPassword, times: 4 })).toEqual([401, 401, 401, 401]);
    expect((await guestLogin({ phone: guest.phone, password: guest.password })).status).toBe(200);
    expect(await failGuest({ phone: guest.phone, wrongPassword: guest.wrongPassword, times: 4 })).toEqual([401, 401, 401, 401]);
  });

  test('the lock survives a new service instance and a cleared limiter (restart)', async () => {
    const guest = nextGuest();
    await registerGuest(guest);
    await failGuest({ phone: guest.phone, wrongPassword: guest.wrongPassword, times: 5 });
    const restarted = new GuestsService(database, context.application.services.reservationsService, environment.GUEST_IDENTITY_PEPPER ?? '');
    await expect(restarted.lockout.assertNotLocked({ tenantId: await tenantId(), scope: 'guest', identifier: canonicalGuestPhone(guest.phone) ?? '' })).rejects.toMatchObject({ status: 429 });
    expect((await guestLogin({ phone: guest.phone, password: guest.password })).status).toBe(429);
  });

  test('known and unknown phones answer identically at every step (no enumeration)', async () => {
    const known = nextGuest();
    const unknown = nextGuest();
    await registerGuest(known);
    const knownReplies = [];
    const unknownReplies = [];
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const knownReply = await guestLogin({ phone: known.phone, password: known.wrongPassword });
      const unknownReply = await guestLogin({ phone: unknown.phone, password: unknown.wrongPassword });
      knownReplies.push({ status: knownReply.status, error: (knownReply.body['error'] as { code: string; message: string }), hasRetry: knownReply.headers.has('retry-after') });
      unknownReplies.push({ status: unknownReply.status, error: (unknownReply.body['error'] as { code: string; message: string }), hasRetry: unknownReply.headers.has('retry-after') });
    }
    expect(knownReplies.map((reply) => reply.status)).toEqual(unknownReplies.map((reply) => reply.status));
    expect(knownReplies[0]?.error.message).toBe(GUEST_MESSAGE);
    expect(knownReplies.map((reply) => reply.error.code)).toEqual(unknownReplies.map((reply) => reply.error.code));
    expect(knownReplies.map((reply) => reply.hasRetry)).toEqual(unknownReplies.map((reply) => reply.hasRetry));
  });

  test('failures and the lock reach the audit trail with a masked target and no phone or CPF', async () => {
    const guest = nextGuest();
    const lines: string[] = [];
    setLogSink((line) => lines.push(line));
    await failGuest({ phone: guest.phone, wrongPassword: guest.wrongPassword, times: 5 });
    setLogSink(undefined);
    const events = await database.select().from(auditEvents).where(eq(auditEvents.action, 'guest.locked'));
    const mine = events.filter((event) => event.targetId === `****${guest.phone.replace(/\D/g, '').slice(-4)}`);
    expect(mine).toHaveLength(1);
    expect(mine[0]?.ip).toStartWith('lockout-ip-');
    expect(mine[0]?.actorId).toBeNull();
    const failed = (await database.select().from(auditEvents).where(eq(auditEvents.action, 'guest.login_failed'))).filter((event) => event.targetId === mine[0]?.targetId);
    expect(failed).toHaveLength(4);
    const dump = JSON.stringify([...mine, ...failed]) + lines.join('\n');
    expect(dump).not.toContain(guest.phone.replace(/\D/g, ''));
    expect(dump).not.toContain(guest.wrongPassword);
  });

  test('sign-up with a registered phone and the wrong CPF counts toward the same lock', async () => {
    const guest = nextGuest();
    await registerGuest(guest);
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 5; attempt += 1) statuses.push((await registerGuest({ phone: guest.phone, cpf: guest.wrongCpf })).status);
    expect(statuses).toEqual([409, 409, 409, 409, 429]);
    expect((await guestLogin({ phone: guest.phone, password: guest.password })).status).toBe(429);
  });
});

describe('staff login lockout', () => {
  const email = 'bloqueio@teste.local';
  const staffLogin = (password: string, mail = email) => {
    ipCounter += 1;
    return context.request({ method: 'POST', path: '/v1/auth/login', ip: `staff-lock-ip-${ipCounter}`, body: { email: mail, password } });
  };

  test('unknown and known e-mails lock alike, with the generic message; the lock escalates and an owner unlock clears it', async () => {
    const created = await context.request({ method: 'POST', path: '/v1/staff', token: ownerToken, body: { name: 'Bloqueio', email, password: 'bloqueio-123', role: 'front_desk' } });
    const staffId = (dataOf<{ id: string }>(created.body)).id;
    const known: number[] = [];
    const unknown: number[] = [];
    for (let attempt = 0; attempt < 6; attempt += 1) {
      known.push((await staffLogin('errada-123')).status);
      unknown.push((await staffLogin('errada-123', 'ninguem-bloqueio@teste.local')).status);
    }
    expect(known).toEqual([401, 401, 401, 401, 429, 429]);
    expect(unknown).toEqual(known);
    const right = await staffLogin('bloqueio-123');
    expect(right.status).toBe(429);
    expect((right.body['error'] as { message: string }).message).toMatch(/Tente de novo em \d+ min\./);

    const events = await database.select().from(auditEvents).where(eq(auditEvents.action, 'staff.lockout'));
    expect(events.length).toBeGreaterThanOrEqual(2);
    expect(JSON.stringify(events)).not.toContain(email);

    await context.request({ method: 'PATCH', path: `/v1/staff/${staffId}`, token: ownerToken, body: { unlock: true } });
    expect((await staffLogin('bloqueio-123')).status).toBe(200);
  });

  test('the staff lock is persisted: it escalates to 30 min on the next round', async () => {
    const other = 'escalada@teste.local';
    for (let attempt = 0; attempt < 5; attempt += 1) await staffLogin('errada-123', other);
    await database.update(loginLockouts).set({ lockedUntil: new Date(Date.now() - 1000) }).where(eq(loginLockouts.scope, LOCKOUT_SCOPE.STAFF));
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 5; attempt += 1) statuses.push((await staffLogin('errada-123', other)).status);
    expect(statuses.at(-1)).toBe(429);
    const locked = await staffLogin('errada-123', other);
    expect(Number(locked.headers.get('retry-after'))).toBeGreaterThan(29 * 60);
  });
});

describe('flood ceilings per IP', () => {
  const noopRoute = (path: string) => defineRoute({ method: 'GET', path, auth: ROUTE_AUTH.PUBLIC, tag: 't', summary: 's', handler: async () => ({ data: 1 }) });
  const build = () => createRouter({
    routes: [noopRoute('/v1/public/x'), noopRoute('/v1/other')], allowedOrigins: new Set(), authenticateStaff: async () => undefined,
    authenticateGuest: async () => undefined, isSecureCookie: false,
  });

  test('/v1/public/* answers 429 with Retry-After after the ceiling, per IP', async () => {
    const router = build();
    const hit = (ip: string) => router.handle(new Request('http://x/v1/public/x'), ip);
    for (let index = 0; index < PUBLIC_CEILING.limit; index += 1) expect((await hit('flood-1'))?.status).toBe(200);
    const blocked = await hit('flood-1');
    expect(blocked?.status).toBe(429);
    expect(Number(blocked?.headers.get('retry-after'))).toBeGreaterThan(0);
    expect((await hit('flood-2'))?.status).toBe(200);
    expect((await router.handle(new Request('http://x/v1/other'), 'flood-1'))?.status).toBe(200);
  });

  test('/v1/auth/* has its own, lower ceiling', () => {
    expect(AUTH_CEILING.limit).toBeLessThan(PUBLIC_CEILING.limit);
  });
});
