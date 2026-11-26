// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { sessions } from '@adatechnology/meta-whatsapp-module';
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { eq, sql } from 'drizzle-orm';

import { database } from '@/infra/database/connection';
import { reservationClaimTokens, reservations, tenants } from '@/infra/database/schema';
import { InboundWorker } from '@/modules/whatsapp/postgresInboundQueue';

import { buildValidCpf } from './cpfFixture';
import { createTestContext, dataOf, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

const SLUG = 'pousada-exemplo';
const CLAIM_PATH = `/v1/public/${SLUG}/guests/me/reservations/claim`;
let context: TestContext;
let tenantId = '';
let counter = 0;

beforeAll(async () => {
  context = await createTestContext();
  const [tenant] = await database.select({ id: tenants.id }).from(tenants);
  tenantId = tenant?.id ?? '';
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
});

async function registerGuest(): Promise<string> {
  counter += 1;
  const response = await context.request({
    method: 'POST', path: `/v1/public/${SLUG}/guests`, ip: `followup-guest-${counter}`,
    body: { name: 'Hóspede Teste', phone: `3599777${String(1000 + counter)}`, cpf: buildValidCpf(counter) },
  });
  expect(response.status).toBe(201);
  return (response.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
}

async function whatsappReservation(phone?: string): Promise<{ id: string; token: string }> {
  counter += 1;
  const created = await context.application.services.reservationsService.create({
    tenantId, channel: 'whatsapp',
    input: { kind: 'lodging', packageId: null, guestName: 'Maria', guestPhone: phone ?? `+5500998${String(60000 + counter)}`, guestEmail: null, checkIn: '2031-08-01', checkOut: '2031-08-03', guests: 2, notes: '' },
  });
  const token = await context.application.services.reservationClaimsService.issue({ tenantId, reservationId: created.id });
  return { id: created.id, token };
}

const claim = (params: { readonly cookie?: string; readonly token: string; readonly ip?: string }) => context.request({
  method: 'POST', path: CLAIM_PATH, body: { token: params.token }, ip: params.ip ?? `followup-claim-${Math.random()}`,
  ...(params.cookie ? { headers: { cookie: params.cookie } } : {}),
});

describe('finding 1: claim limiter is spent only by authenticated guests, per guest', () => {
  test('anonymous floods from the same IP do not burn the budget of a logged-in guest', async () => {
    const cookie = await registerGuest();
    const ip = 'followup-shared-ip';
    for (let attempt = 0; attempt < 15; attempt += 1) expect((await claim({ token: 'z'.repeat(43), ip })).status).toBe(401);
    expect((await claim({ cookie, token: 'z'.repeat(43), ip })).status).toBe(404);
  });

  test('two guests behind the same IP have separate budgets', async () => {
    const first = await registerGuest();
    const second = await registerGuest();
    const ip = 'followup-shared-ip-2';
    for (let attempt = 0; attempt < 10; attempt += 1) expect((await claim({ cookie: first, token: 'z'.repeat(43), ip })).status).toBe(404);
    expect((await claim({ cookie: first, token: 'z'.repeat(43), ip })).status).toBe(429);
    expect((await claim({ cookie: second, token: 'z'.repeat(43), ip })).status).toBe(404);
  });
});

describe('finding 2: login and sign-up limits per IP + account key', () => {
  test('staff login: one e-mail is limited, other e-mails behind the same IP are not', async () => {
    const login = (email: string) => context.request({ method: 'POST', path: '/v1/auth/login', ip: 'followup-login-staff', body: { email, password: 'errada-123' } });
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 12; attempt += 1) statuses.push((await login('ninguem@example.invalid')).status);
    expect(statuses).toContain(429);
    expect((await login('outro@example.invalid')).status).not.toBe(429);
  });

  test('guest login: one phone is limited, other phones behind the same IP are not', async () => {
    const ip = 'followup-login-guest';
    const login = (phone: string) => context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests/login`, ip, body: { phone, cpf: buildValidCpf(1) } });
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 12; attempt += 1) statuses.push((await login('00999000111')).status);
    expect(statuses).toContain(429);
    expect((await login('00999000222')).status).not.toBe(429);
  });

  test('guest sign-up: the same phone repeated from one IP is limited, a different one is not', async () => {
    const ip = 'followup-register-ip';
    const register = (phone: string) => context.request({
      method: 'POST', path: `/v1/public/${SLUG}/guests`, ip, body: { name: 'Hóspede', phone, cpf: buildValidCpf(2) },
    });
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 12; attempt += 1) statuses.push((await register('00999000333')).status);
    expect(statuses).toContain(429);
    expect((await register('00999000444')).status).toBe(201);
  });
});

describe('finding 4: claim links are invalidated and cleaned up', () => {
  test('a new link for the same reservation invalidates the previous one', async () => {
    const cookie = await registerGuest();
    const reservation = await whatsappReservation();
    const newer = await context.application.services.reservationClaimsService.issue({ tenantId, reservationId: reservation.id });
    expect((await claim({ cookie, token: reservation.token })).status).toBe(404);
    expect((await claim({ cookie, token: newer })).status).toBe(200);
  });

  test.each(['cancelled', 'refused'])('a %s reservation can no longer be claimed', async (status) => {
    const cookie = await registerGuest();
    const reservation = await whatsappReservation();
    const ownerToken = await context.loginAsOwner();
    const response = await context.request({ method: 'POST', path: `/v1/reservations/${reservation.id}/status`, token: ownerToken, body: { status } });
    expect(response.status).toBe(200);
    expect((await claim({ cookie, token: reservation.token })).status).toBe(404);
    const [row] = await database.select().from(reservations).where(eq(reservations.id, reservation.id));
    expect(row?.guestAccountId).toBeNull();
  });

  test('maintenance deletes links expired over 30 days ago and keeps newer ones', async () => {
    const old = await whatsappReservation();
    const recent = await whatsappReservation();
    await database.update(reservationClaimTokens).set({ expiresAt: sql`now() - interval '31 days'` }).where(eq(reservationClaimTokens.reservationId, old.id));
    await database.update(reservationClaimTokens).set({ expiresAt: sql`now() - interval '1 day'` }).where(eq(reservationClaimTokens.reservationId, recent.id));
    await new InboundWorker({ database, process: async () => undefined }).runMaintenance();
    expect(await database.select().from(reservationClaimTokens).where(eq(reservationClaimTokens.reservationId, old.id))).toHaveLength(0);
    expect(await database.select().from(reservationClaimTokens).where(eq(reservationClaimTokens.reservationId, recent.id))).toHaveLength(1);
  });
});

describe('finding 5: the most recent session wins when a number has several', () => {
  test('sessionForPhone and the reservation view both pick the newest session, without duplicate rows', async () => {
    const phone = '5500997712345';
    const [older] = await database.insert(sessions).values({ companyId: tenantId, whatsappNumber: phone, updatedAt: new Date('2031-01-01') } as never).returning();
    const [newer] = await database.insert(sessions).values({ companyId: tenantId, whatsappNumber: '550097712345', updatedAt: new Date('2031-02-01') } as never).returning();
    const reservation = await whatsappReservation('00997712345');
    const found = await context.application.services.conversationsService.sessionForPhone({ tenantId, phone });
    expect(found?.id).toBe(newer?.id ?? '');
    expect(found?.id).not.toBe(older?.id ?? '');
    const view = await context.application.services.reservationsService.findById({ tenantId, reservationId: reservation.id });
    expect(view.conversationId).toBe(newer?.id ?? '');
    const ownerToken = await context.loginAsOwner();
    const list = await context.request({ method: 'GET', path: '/v1/reservations?search=Maria', token: ownerToken });
    const ids = (dataOf<{ id: string }[]>(list.body)).map((item) => item.id);
    expect(ids.filter((id) => id === reservation.id)).toHaveLength(1);
  });
});

describe('finding 6: concurrent claims of the same token', () => {
  test('one wins with 200, the other gets 404, and the reservation is linked once', async () => {
    const first = await registerGuest();
    const second = await registerGuest();
    const reservation = await whatsappReservation();
    const results = await Promise.all([claim({ cookie: first, token: reservation.token }), claim({ cookie: second, token: reservation.token })]);
    expect(results.map((result) => result.status).sort()).toEqual([200, 404]);
    const [row] = await database.select().from(reservations).where(eq(reservations.id, reservation.id));
    expect(row?.guestAccountId).not.toBeNull();
    const [token] = await database.select().from(reservationClaimTokens).where(eq(reservationClaimTokens.reservationId, reservation.id));
    expect(token?.usedAt).not.toBeNull();
  });
});
