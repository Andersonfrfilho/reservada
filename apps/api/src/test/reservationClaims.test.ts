// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { database } from '@/infra/database/connection';
import { reservationClaimTokens, reservations, tenants } from '@/infra/database/schema';
import { hashToken } from '@/modules/staff/shared/tokens';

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
    method: 'POST', path: `/v1/public/${SLUG}/guests`, ip: `claim-guest-${counter}`,
    body: { name: 'Hóspede Teste', phone: `3599888${String(1000 + counter)}`, cpf: buildValidCpf(counter + 500) },
  });
  expect(response.status).toBe(201);
  return (response.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
}

async function whatsappReservation(): Promise<{ id: string; code: string; token: string }> {
  counter += 1;
  const created = await context.application.services.reservationsService.create({
    tenantId, channel: 'whatsapp',
    input: { kind: 'lodging', packageId: null, guestName: 'Maria', guestPhone: `+5500999${String(70000 + counter)}`, guestEmail: null, checkIn: '2031-07-01', checkOut: '2031-07-03', guests: 2, notes: '' },
  });
  const token = await context.application.services.reservationClaimsService.issue({ tenantId, reservationId: created.id });
  return { id: created.id, code: created.code, token };
}

const claim = (params: { readonly cookie?: string; readonly token: string }) => context.request({
  method: 'POST', path: CLAIM_PATH, body: { token: params.token }, ip: `claim-${Math.random()}`,
  ...(params.cookie ? { headers: { cookie: params.cookie } } : {}),
});

describe('G2 reservation claim link', () => {
  test('happy path: the reservation joins the account, shows in the guest area, and only the hash is stored', async () => {
    const cookie = await registerGuest();
    const reservation = await whatsappReservation();
    const [stored] = await database.select().from(reservationClaimTokens).where(eq(reservationClaimTokens.reservationId, reservation.id));
    expect(stored?.tokenHash).toBe(hashToken(reservation.token));
    expect(JSON.stringify(stored)).not.toContain(reservation.token);
    const expiresInDays = ((stored?.expiresAt.getTime() ?? 0) - Date.now()) / 86_400_000;
    expect(expiresInDays).toBeGreaterThan(29.9);
    expect(expiresInDays).toBeLessThanOrEqual(30);
    const response = await claim({ cookie, token: reservation.token });
    expect(response.status).toBe(200);
    expect(dataOf<{ code: string }>(response.body).code).toBe(reservation.code);
    const mine = await context.request({ method: 'GET', path: `/v1/public/${SLUG}/guests/me/reservations`, headers: { cookie } });
    expect(dataOf<{ code: string }[]>(mine.body).map((item) => item.code)).toContain(reservation.code);
  });

  test('a used token is a generic 404', async () => {
    const cookie = await registerGuest();
    const reservation = await whatsappReservation();
    expect((await claim({ cookie, token: reservation.token })).status).toBe(200);
    expect((await claim({ cookie: await registerGuest(), token: reservation.token })).status).toBe(404);
  });

  test('an expired token is a 404 and links nothing', async () => {
    const cookie = await registerGuest();
    const reservation = await whatsappReservation();
    await database.update(reservationClaimTokens).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(reservationClaimTokens.reservationId, reservation.id));
    expect((await claim({ cookie, token: reservation.token })).status).toBe(404);
    const [row] = await database.select().from(reservations).where(eq(reservations.id, reservation.id));
    expect(row?.guestAccountId).toBeNull();
  });

  test('an unknown token is the same 404', async () => {
    expect((await claim({ cookie: await registerGuest(), token: 'x'.repeat(43) })).status).toBe(404);
  });

  test('a token of another tenant is a 404', async () => {
    const cookie = await registerGuest();
    const reservation = await whatsappReservation();
    const [other] = await database.insert(tenants).values({ slug: 'outro-exemplo', name: 'Outro', timezone: 'America/Sao_Paulo', siteSettings: {} } as never).returning();
    await database.update(reservationClaimTokens).set({ tenantId: other?.id ?? '' }).where(eq(reservationClaimTokens.reservationId, reservation.id));
    expect((await claim({ cookie, token: reservation.token })).status).toBe(404);
    const [row] = await database.select().from(reservations).where(eq(reservations.id, reservation.id));
    expect(row?.guestAccountId).toBeNull();
  });

  test('a reservation already linked to another account is a 409 and the token stays usable', async () => {
    const first = await registerGuest();
    const second = await registerGuest();
    const reservation = await whatsappReservation();
    const other = await whatsappReservation();
    expect((await claim({ cookie: first, token: reservation.token })).status).toBe(200);
    const [owned] = await database.select().from(reservations).where(eq(reservations.id, reservation.id));
    await database.update(reservations).set({ guestAccountId: owned?.guestAccountId ?? null }).where(eq(reservations.id, other.id));
    expect((await claim({ cookie: second, token: other.token })).status).toBe(409);
    const [token] = await database.select().from(reservationClaimTokens).where(eq(reservationClaimTokens.reservationId, other.id));
    expect(token?.usedAt).toBeNull();
  });

  test('a guest who is not logged in gets 401 and the token is not consumed', async () => {
    const reservation = await whatsappReservation();
    expect((await claim({ token: reservation.token })).status).toBe(401);
    const [token] = await database.select().from(reservationClaimTokens).where(eq(reservationClaimTokens.reservationId, reservation.id));
    expect(token?.usedAt).toBeNull();
  });

  test('the route is rate limited', async () => {
    const cookie = await registerGuest();
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 12; attempt += 1) {
      statuses.push((await context.request({ method: 'POST', path: CLAIM_PATH, body: { token: 'y'.repeat(43) }, ip: 'claim-flood', headers: { cookie } })).status);
    }
    expect(statuses).toContain(429);
  });
});
