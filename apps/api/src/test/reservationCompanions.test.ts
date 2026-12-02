// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { reservations } from '@/infra/database/schema';

import { buildValidCpf } from './cpfFixture';
import { createTestContext, dataOf, openGuestSession, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

setDefaultTimeout(30_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const ADULT = { name: 'Marta Exemplo', ageGroup: 'adult' };
const CHILD = { name: 'Davi Exemplo', ageGroup: 'child', childAge: 6, dietaryNotes: 'Sem lactose', notes: 'Dorme no mesmo quarto' };

type CompanionBody = { id: string; name: string; ageGroup: string; childAge: number | null; dietaryNotes: string; notes: string };
type Booked = { id: string; code: string; cookie: string };

let context: TestContext;
let ownerToken: string;
let seed = 700;

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

// A site request signs the guest in (phone + CPF) and ties the reservation to the new account.
type Party = { readonly guests?: number; readonly adults?: number; readonly children?: number; readonly childrenAges?: number[] };
const WITH_CHILD: Party = { adults: 3, children: 1, childrenAges: [6] };

async function bookAsGuest(params: Party): Promise<Booked> {
  seed += 1;
  const response = await context.request({
    method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: `companions-${seed}`,
    body: {
      kind: 'event', guestName: 'Hóspede Teste', guestPhone: `0099999${String(2000 + seed)}`, guestEmail: null, checkIn: '2031-03-10', checkOut: null,
      ...params, notes: '', guestCpf: buildValidCpf(seed), acceptsPrivacy: true,
    },
  });
  expect(response.status).toBe(201);
  const code = dataOf<{ code: string }>(response.body).code;
  const cookie = await openGuestSession({ context, slug: SLUG, phone: `0099999${String(2000 + seed)}`, cpf: buildValidCpf(seed), ip: `companions-${seed}` });
  const [row] = await database.select({ id: reservations.id }).from(reservations).where(eq(reservations.code, code));
  return { id: row?.id ?? '', code, cookie };
}

const staffPath = (booked: Booked): string => `/v1/reservations/${booked.id}/companions`;
const guestPath = (booked: Booked): string => `/v1/public/${SLUG}/guests/me/reservations/${booked.code}/companions`;
const staffPut = (booked: Booked, companions: unknown[]) => context.request({ method: 'PUT', path: staffPath(booked), token: ownerToken, body: { companions } });
const guestPut = (booked: Booked, companions: unknown[], cookie = booked.cookie) => context.request({ method: 'PUT', path: guestPath(booked), headers: { cookie }, body: { companions } });

async function changeCount(booked: Booked): Promise<number> {
  const detail = dataOf<{ history: { action: string }[] }>((await context.request({ method: 'GET', path: `/v1/reservations/${booked.id}`, token: ownerToken })).body);
  return detail.history.filter((entry) => entry.action === 'reservation.companions_changed').length;
}

describe('reservation companions', () => {
  test('staff replaces the whole list and reads it back in order, with the count on the list item', async () => {
    const booked = await bookAsGuest(WITH_CHILD);
    const saved = await staffPut(booked, [CHILD, ADULT]);
    expect(saved.status).toBe(200);
    expect(dataOf<CompanionBody[]>(saved.body).map((companion) => companion.name)).toEqual(['Marta Exemplo', 'Davi Exemplo']);
    const read = dataOf<CompanionBody[]>((await context.request({ method: 'GET', path: staffPath(booked), token: ownerToken })).body);
    expect(read[1]).toMatchObject({ ageGroup: 'child', childAge: 6, dietaryNotes: 'Sem lactose', notes: 'Dorme no mesmo quarto' });
    expect(read[0]).toMatchObject({ ageGroup: 'adult', childAge: null, dietaryNotes: '', notes: '' });
    const detail = dataOf<{ companionsCount: number; companions: CompanionBody[] }>((await context.request({ method: 'GET', path: `/v1/reservations/${booked.id}`, token: ownerToken })).body);
    expect(detail.companionsCount).toBe(2);
    expect(detail.companions).toHaveLength(2);
    const list = dataOf<{ id: string; companionsCount: number }[]>((await context.request({ method: 'GET', path: '/v1/reservations?perPage=100', token: ownerToken })).body);
    expect(list.find((item) => item.id === booked.id)?.companionsCount).toBe(2);
  });

  test('replace swaps the list, saving the same list again changes nothing, and an empty list clears it', async () => {
    const booked = await bookAsGuest(WITH_CHILD);
    await staffPut(booked, [ADULT, CHILD]);
    expect(await changeCount(booked)).toBe(1);
    await staffPut(booked, [ADULT, CHILD]);
    expect(await changeCount(booked)).toBe(1);
    const replaced = dataOf<CompanionBody[]>((await staffPut(booked, [CHILD])).body);
    expect(replaced.map((companion) => companion.name)).toEqual(['Davi Exemplo']);
    expect(await changeCount(booked)).toBe(2);
    expect(dataOf<CompanionBody[]>((await staffPut(booked, [])).body)).toEqual([]);
    expect(dataOf<CompanionBody[]>((await context.request({ method: 'GET', path: staffPath(booked), token: ownerToken })).body)).toEqual([]);
  });

  test('the audit entry names who and what, never a companion', async () => {
    const booked = await bookAsGuest({ guests: 3 });
    await staffPut(booked, [{ ...ADULT, name: 'Nome Que Nao Pode Vazar' }]);
    await guestPut(booked, []);
    const detail = dataOf<{ history: { action: string; metadata: Record<string, unknown> }[] }>((await context.request({ method: 'GET', path: `/v1/reservations/${booked.id}`, token: ownerToken })).body);
    const entries = detail.history.filter((entry) => entry.action === 'reservation.companions_changed');
    expect(entries.map((entry) => entry.metadata)).toEqual([{ previousCount: 1, count: 0 }, { previousCount: 0, count: 1 }]);
    expect(JSON.stringify(detail.history)).not.toContain('Nome Que Nao Pode Vazar');
  });

  test('the limit is the head count minus the booker, for staff and for the guest', async () => {
    const booked = await bookAsGuest({ adults: 2, children: 1, childrenAges: [6] });
    expect((await staffPut(booked, [ADULT, CHILD])).status).toBe(200);
    const overStaff = await staffPut(booked, [ADULT, CHILD, ADULT]);
    expect(overStaff.status).toBe(400);
    expect((overStaff.body['error'] as { code: string }).code).toBe('COMPANIONS_LIMIT_EXCEEDED');
    expect((await guestPut(booked, [ADULT, CHILD, ADULT])).status).toBe(400);
    const alone = await bookAsGuest({ guests: 1 });
    expect((await staffPut(alone, [ADULT])).status).toBe(400);
  });

  test('lowering the head count below the listed companions is refused', async () => {
    const booked = await bookAsGuest({ adults: 2, children: 1, childrenAges: [6] });
    await staffPut(booked, [ADULT, CHILD]);
    const lowered = await context.request({ method: 'PATCH', path: `/v1/reservations/${booked.id}`, token: ownerToken, body: { guests: 2 } });
    expect(lowered.status).toBe(400);
    expect((await context.request({ method: 'PATCH', path: `/v1/reservations/${booked.id}`, token: ownerToken, body: { adults: 2, children: 1, childrenAges: [6] } })).status).toBe(200);
  });

  test('validation: name, age group, child age and note sizes', async () => {
    const booked = await bookAsGuest({ adults: 4, children: 2, childrenAges: [0, 9] });
    const invalid: unknown[][] = [
      [{ ...ADULT, name: ' A ' }], [{ ...ADULT, ageGroup: 'teen' }], [{ ...ADULT, childAge: 5 }], [{ ...CHILD, childAge: 18 }], [{ ...CHILD, childAge: -1 }],
      [{ ...ADULT, dietaryNotes: 'x'.repeat(201) }], [{ ...ADULT, notes: 'x'.repeat(301) }],
    ];
    for (const companions of invalid) expect((await staffPut(booked, companions)).status).toBe(400);
    const trimmed = dataOf<CompanionBody[]>((await staffPut(booked, [{ ...CHILD, name: '  Davi Exemplo  ', childAge: 0 }, { ...CHILD, childAge: null }])).body);
    expect(trimmed.map((companion) => [companion.name, companion.childAge])).toEqual([['Davi Exemplo', 0], ['Davi Exemplo', 9]]);
  });

  test('a guest reads and replaces the list of their own reservation', async () => {
    const booked = await bookAsGuest(WITH_CHILD);
    expect((await guestPut(booked, [ADULT, CHILD])).status).toBe(200);
    const read = dataOf<CompanionBody[]>((await context.request({ method: 'GET', path: guestPath(booked), headers: { cookie: booked.cookie } })).body);
    expect(read.map((companion) => companion.name)).toEqual(['Marta Exemplo', 'Davi Exemplo']);
    const staffView = dataOf<CompanionBody[]>((await context.request({ method: 'GET', path: staffPath(booked), token: ownerToken })).body);
    expect(staffView).toHaveLength(2);
  });

  test('BOLA: another guest, no session, and a staff token get nothing from a guest reservation', async () => {
    const mine = await bookAsGuest({ guests: 4 });
    const theirs = await bookAsGuest({ guests: 4 });
    await staffPut(theirs, [ADULT]);
    const read = await context.request({ method: 'GET', path: guestPath(theirs), headers: { cookie: mine.cookie } });
    expect(read.status).toBe(404);
    const write = await guestPut(theirs, [CHILD], mine.cookie);
    expect(write.status).toBe(404);
    expect(dataOf<CompanionBody[]>((await context.request({ method: 'GET', path: staffPath(theirs), token: ownerToken })).body).map((companion) => companion.name)).toEqual(['Marta Exemplo']);
    expect((await context.request({ method: 'GET', path: guestPath(theirs) })).status).toBe(401);
    expect((await context.request({ method: 'PUT', path: guestPath(theirs), token: ownerToken, body: { companions: [] } })).status).toBe(401);
    expect((await context.request({ method: 'GET', path: staffPath(theirs), headers: { cookie: theirs.cookie } })).status).toBe(401);
  });

  test('a guest can edit while pending or confirmed, and not after a decision against the booking or after check-in', async () => {
    const booked = await bookAsGuest(WITH_CHILD);
    expect((await guestPut(booked, [ADULT])).status).toBe(200);
    await context.request({ method: 'POST', path: `/v1/reservations/${booked.id}/status`, token: ownerToken, body: { status: 'confirmed' } });
    expect((await guestPut(booked, [ADULT, CHILD])).status).toBe(200);
    await context.request({ method: 'POST', path: `/v1/reservations/${booked.id}/status`, token: ownerToken, body: { status: 'cancelled' } });
    const cancelled = await guestPut(booked, [CHILD]);
    expect(cancelled.status).toBe(409);
    expect((cancelled.body['error'] as { code: string }).code).toBe('COMPANIONS_LOCKED');
    expect((await context.request({ method: 'GET', path: guestPath(booked), headers: { cookie: booked.cookie } })).status).toBe(200);
    expect((await staffPut(booked, [CHILD])).status).toBe(200);

    const past = await bookAsGuest({ guests: 4 });
    await database.update(reservations).set({ checkIn: '2020-01-10' }).where(eq(reservations.id, past.id));
    expect((await guestPut(past, [ADULT])).status).toBe(409);
  });

  test('the child age is the one of the booking, and a place is by group: adults − 1 adult places and one per child', async () => {
    const booked = await bookAsGuest({ adults: 3, children: 2, childrenAges: [4, 11] });
    const typedWrongAge = dataOf<CompanionBody[]>((await staffPut(booked, [{ ...CHILD, slot: 1, childAge: 2 }, { ...ADULT, slot: 1 }])).body);
    expect(typedWrongAge.map((companion) => [companion.ageGroup, companion.childAge])).toEqual([['adult', null], ['child', 11]]);
    expect((await staffPut(booked, [{ ...ADULT, slot: 2 }])).status).toBe(400);
    expect((await staffPut(booked, [{ ...CHILD, slot: 2 }])).status).toBe(400);
    expect((await staffPut(booked, [{ ...ADULT, slot: 0 }, { ...ADULT, slot: 0 }])).status).toBe(400);
    const tooManyChildren = await staffPut(booked, [CHILD, CHILD, CHILD]);
    expect((tooManyChildren.body['error'] as { code: string }).code).toBe('COMPANIONS_LIMIT_EXCEEDED');
    const noChildren = await bookAsGuest({ guests: 3 });
    expect((await staffPut(noChildren, [CHILD])).status).toBe(400);
  });

  test('changing the ages in the panel rewrites the age of the child companions', async () => {
    const booked = await bookAsGuest({ adults: 2, children: 1, childrenAges: [4] });
    await staffPut(booked, [CHILD]);
    await context.request({ method: 'PATCH', path: `/v1/reservations/${booked.id}`, token: ownerToken, body: { adults: 2, children: 1, childrenAges: [9] } });
    const read = dataOf<CompanionBody[]>((await context.request({ method: 'GET', path: staffPath(booked), token: ownerToken })).body);
    expect(read.map((companion) => companion.childAge)).toEqual([9]);
  });

  test('every companions route is in the OpenAPI document', async () => {
    const document = (await context.request({ method: 'GET', path: '/v1/openapi.json' })).body as unknown as { paths: Record<string, Record<string, unknown>> };
    for (const path of ['/v1/reservations/{id}/companions', '/v1/public/{slug}/guests/me/reservations/{code}/companions']) {
      expect(document.paths[path]?.['get']).toBeDefined();
      expect(document.paths[path]?.['put']).toBeDefined();
    }
  });
});
