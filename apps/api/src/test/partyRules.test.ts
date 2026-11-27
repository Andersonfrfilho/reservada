// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { reservations } from '@/infra/database/schema';
import { describeParty, resolveParty } from '@/shared/booking/party';

import { buildValidCpf } from './cpfFixture';
import { createTestContext, dataOf, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

setDefaultTimeout(30_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
let context: TestContext;
let ownerToken: string;
let seed = 5000;

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

function siteBody(party: Record<string, unknown>) {
  seed += 1;
  return {
    kind: 'event', guestName: 'Hóspede Teste', guestPhone: `0099999${String(3000 + seed)}`, guestEmail: null, checkIn: '2031-05-10', checkOut: null,
    notes: '', guestCpf: buildValidCpf(seed), acceptsPrivacy: true, ...party,
  };
}

const send = (path: string, body: unknown) => context.request({ method: 'POST', path: `/v1/public/${SLUG}/${path}`, ip: `party-${seed}`, body });

describe('resolveParty', () => {
  test('adults + children + one age per child; a legacy total is all adults', () => {
    expect(resolveParty({ adults: 2, children: 2, childrenAges: [4, 9] })).toEqual({ adults: 2, children: 2, childrenAges: [4, 9], childrenMonths: [null, null], babies: 0, cribsNeeded: 0, guests: 4 });
    expect(resolveParty({ guests: 5 })).toEqual({ adults: 5, children: 0, childrenAges: [], childrenMonths: [], babies: 0, cribsNeeded: 0, guests: 5 });
    expect(describeParty({ adults: 2, children: 1, childrenAges: [6] })).toBe('2 adultos · 1 criança (6 anos)');
    expect(describeParty({ adults: 1, children: 2, childrenAges: [1, 9] })).toBe('1 adulto · 1 criança (9 anos) · 1 bebê (1 ano) · berço: não');
  });

  test('refuses a missing or out-of-range age, no adult and a total that does not add up', () => {
    expect(() => resolveParty({ adults: 2, children: 1 })).toThrow();
    expect(() => resolveParty({ adults: 2, children: 1, childrenAges: [18] })).toThrow();
    expect(() => resolveParty({ adults: 2, children: 1, childrenAges: [-1] })).toThrow();
    expect(() => resolveParty({ adults: 0, children: 1, childrenAges: [3] })).toThrow();
    expect(() => resolveParty({ guests: 5, adults: 2, children: 1, childrenAges: [3] })).toThrow();
    expect(() => resolveParty({})).toThrow();
  });
});

describe('party in the requests', () => {
  test('a site request stores adults, children, ages and the total, and the panel shows them', async () => {
    const response = await send('reservation-requests', siteBody({ adults: 2, children: 2, childrenAges: [3, 8] }));
    expect(response.status).toBe(201);
    const code = dataOf<{ code: string }>(response.body).code;
    const [row] = await database.select().from(reservations).where(eq(reservations.code, code));
    expect(row).toMatchObject({ guests: 4, adults: 2, children: 2, childrenAges: [3, 8] });
    const list = dataOf<{ code: string; adults: number; children: number; childrenAges: number[]; guests: number }[]>((await context.request({ method: 'GET', path: `/v1/reservations?search=${code}`, token: ownerToken })).body);
    expect(list[0]).toMatchObject({ guests: 4, adults: 2, children: 2, childrenAges: [3, 8] });
  });

  test('the old "guests" total still works and means adults', async () => {
    const code = dataOf<{ code: string }>((await send('reservation-requests', siteBody({ guests: 3 }))).body).code;
    const [row] = await database.select().from(reservations).where(eq(reservations.code, code));
    expect(row).toMatchObject({ guests: 3, adults: 3, children: 0, childrenAges: [] });
  });

  test('a child without age, an age over 17 and a wrong total are refused with 400', async () => {
    for (const party of [{ adults: 2, children: 1 }, { adults: 2, children: 1, childrenAges: [18] }, { adults: 0, children: 1, childrenAges: [3] }, { guests: 9, adults: 2, children: 1, childrenAges: [3] }]) {
      expect((await send('reservation-requests', siteBody(party))).status).toBe(400);
    }
  });

  test('quote requests carry the party and companions too', async () => {
    const response = await send('quote-requests', { ...siteBody({ adults: 2, children: 1, childrenAges: [5], companions: [{ name: 'Davi Exemplo', ageGroup: 'child', slot: 0 }] }), checkOut: null });
    expect(response.status).toBe(201);
    const [row] = await database.select().from(reservations).where(eq(reservations.code, dataOf<{ code: string }>(response.body).code));
    expect(row).toMatchObject({ requestType: 'quote', adults: 2, children: 1, childrenAges: [5] });
  });

  test('the panel creates and edits with the party; the package minimum and maximum count adults + children', async () => {
    const created = await context.request({
      method: 'POST', path: '/v1/reservations', token: ownerToken,
      body: { kind: 'event', guestName: 'Maria Exemplo', guestPhone: '00999994001', checkIn: '2031-06-10', adults: 3, children: 1, childrenAges: [7], companions: [{ name: 'Davi Exemplo', ageGroup: 'child' }] },
    });
    expect(created.status).toBe(201);
    const id = dataOf<{ id: string; guests: number; adults: number; children: number }>(created.body);
    expect(id).toMatchObject({ guests: 4, adults: 3, children: 1 });
    const edited = await context.request({ method: 'PATCH', path: `/v1/reservations/${id.id}`, token: ownerToken, body: { adults: 2, children: 2, childrenAges: [7, 12] } });
    expect(dataOf<{ guests: number; childrenAges: number[] }>(edited.body)).toMatchObject({ guests: 4, childrenAges: [7, 12] });
    const withoutAges = await context.request({ method: 'PATCH', path: `/v1/reservations/${id.id}`, token: ownerToken, body: { adults: 2, children: 2 } });
    expect(withoutAges.status).toBe(400);
  });

  test('a table booking takes adults and children and optional companions', async () => {
    const response = await send('table-bookings', {
      date: '2031-06-16', time: '12:30', adults: 2, children: 1, childrenAges: [4], guestName: 'Maria Exemplo', guestPhone: '00999994002', guestEmail: null,
      guestCpf: buildValidCpf(77), acceptsPrivacy: true, notes: '', companions: [{ name: 'Davi Exemplo', ageGroup: 'child' }],
    });
    expect(response.status).toBe(201);
    const [row] = await database.select().from(reservations).where(eq(reservations.code, dataOf<{ code: string }>(response.body).code));
    expect(row).toMatchObject({ kind: 'restaurant', guests: 3, adults: 2, children: 1, childrenAges: [4] });
    const kept = await context.request({ method: 'GET', path: `/v1/reservations/${row?.id ?? ''}/companions`, token: ownerToken });
    expect(dataOf<{ name: string; childAge: number }[]>(kept.body)).toMatchObject([{ name: 'Davi Exemplo', childAge: 4 }]);
    expect((await send('table-bookings', { date: '2031-06-16', time: '12:30', adults: 1, children: 1, guestName: 'Maria Exemplo', guestPhone: '00999994003', guestCpf: buildValidCpf(78), acceptsPrivacy: true })).status).toBe(400);
  });
});
