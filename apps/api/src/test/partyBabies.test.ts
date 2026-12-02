// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { auditEvents, reservations } from '@/infra/database/schema';
import { BABY_MAXIMUM_AGE, describeChildAge, describeParty, isBabyAge, resolveParty } from '@/shared/booking/party';
import { RESERVATION_COLUMNS } from '@/modules/exports/exportAreas';
import type { ReservationView } from '@/modules/reservations/reservation.types';
import { describeOccasion, resolveWelcome } from '@/shared/booking/welcome';

import { buildValidCpf } from './cpfFixture';
import { createTestContext, dataOf, openGuestSession, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

setDefaultTimeout(30_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
let context: TestContext;
let ownerToken: string;
let seed = 100;

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

describe('babies are derived from the age', () => {
  test('0 to 2 years is a baby, 3 is a child', () => {
    expect(BABY_MAXIMUM_AGE).toBe(2);
    expect([0, 1, 2].every(isBabyAge)).toBe(true);
    expect(isBabyAge(3)).toBe(false);
    expect(resolveParty({ adults: 2, children: 3, childrenAges: [0, 2, 6] })).toMatchObject({ babies: 2, guests: 5 });
  });

  test('labels: months under a year, "menos de 1 ano" without months, years after', () => {
    expect(describeChildAge({ age: 0, months: 8 })).toBe('8 meses');
    expect(describeChildAge({ age: 0, months: 1 })).toBe('1 mês');
    expect(describeChildAge({ age: 0 })).toBe('menos de 1 ano');
    expect(describeChildAge({ age: 1 })).toBe('1 ano');
    expect(describeChildAge({ age: 2 })).toBe('2 anos');
  });

  test('the summary splits children and babies and ends with the crib', () => {
    const base = { adults: 2, children: 2, childrenAges: [6, 0], childrenMonths: [null, 8] };
    expect(describeParty({ ...base, cribsNeeded: 1 })).toBe('2 adultos · 1 criança (6 anos) · 1 bebê (8 meses) · berço: sim');
    expect(describeParty({ ...base, cribsNeeded: 0 })).toBe('2 adultos · 1 criança (6 anos) · 1 bebê (8 meses) · berço: não');
    expect(describeParty({ adults: 2, children: 1, childrenAges: [6] })).toBe('2 adultos · 1 criança (6 anos)');
  });

  test('months only for a child under 1 year, 1 to 11, one entry per child', () => {
    expect(resolveParty({ adults: 1, children: 1, childrenAges: [0], childrenMonths: [8] }).childrenMonths).toEqual([8]);
    expect(() => resolveParty({ adults: 1, children: 1, childrenAges: [1], childrenMonths: [8] })).toThrow();
    expect(() => resolveParty({ adults: 1, children: 1, childrenAges: [0], childrenMonths: [12] })).toThrow();
    expect(() => resolveParty({ adults: 1, children: 1, childrenAges: [0], childrenMonths: [] })).toThrow();
  });

  test('cribs never pass the number of babies', () => {
    expect(resolveParty({ adults: 2, children: 1, childrenAges: [1], cribsNeeded: 1 }).cribsNeeded).toBe(1);
    expect(() => resolveParty({ adults: 2, children: 1, childrenAges: [5], cribsNeeded: 1 })).toThrow();
    expect(() => resolveParty({ adults: 2, children: 2, childrenAges: [1, 0], cribsNeeded: 3 })).toThrow();
  });
});

describe('welcome surprise rules', () => {
  test('everything optional; a note without occasion and "other" without text are refused', () => {
    expect(resolveWelcome({})).toEqual({ occasionKind: null, occasionNote: null, occasionDate: null, lovesNote: null });
    expect(resolveWelcome({ lovesNote: '  vinho tinto ' }).lovesNote).toBe('vinho tinto');
    expect(() => resolveWelcome({ occasionNote: 'Ana' })).toThrow();
    expect(() => resolveWelcome({ occasionKind: 'other' })).toThrow();
    expect(() => resolveWelcome({ occasionKind: 'party' })).toThrow();
    expect(() => resolveWelcome({ occasionKind: 'other', occasionNote: 'x'.repeat(121) })).toThrow();
    expect(() => resolveWelcome({ lovesNote: 'x'.repeat(201) })).toThrow();
    expect(() => resolveWelcome({ occasionKind: 'birthday', occasionDate: '12/12/2031' })).toThrow();
  });

  test('describes the occasion', () => {
    expect(describeOccasion(resolveWelcome({ occasionKind: 'birthday', occasionNote: 'Ana', occasionDate: '2031-12-12' }))).toBe('Aniversário (Ana) · 12/12');
    expect(describeOccasion(resolveWelcome({ occasionKind: 'other', occasionNote: 'bodas de prata' }))).toBe('Outro: bodas de prata');
    expect(describeOccasion(resolveWelcome({}))).toBeNull();
  });
});

function siteBody(extra: Record<string, unknown>) {
  seed += 1;
  return {
    kind: 'event', guestName: 'Hóspede Teste', guestPhone: `0099999${String(5000 + seed)}`, guestEmail: null, checkIn: '2031-07-10', checkOut: null,
    notes: '', guestCpf: buildValidCpf(seed), acceptsPrivacy: true, ...extra,
  };
}

const send = (path: string, body: unknown) => context.request({ method: 'POST', path: `/v1/public/${SLUG}/${path}`, ip: `babies-${seed}`, body });

describe('babies and cribs through the API', () => {
  test('the site stores months and cribs; staff sees them in the list and the export', async () => {
    const response = await send('reservation-requests', siteBody({ adults: 2, children: 2, childrenAges: [6, 0], childrenMonths: [null, 8], cribsNeeded: 1 }));
    expect(response.status).toBe(201);
    const code = dataOf<{ code: string }>(response.body).code;
    const [row] = await database.select().from(reservations).where(eq(reservations.code, code));
    expect(row).toMatchObject({ childrenAges: [6, 0], childrenMonths: [null, 8], cribsNeeded: 1 });
    const list = dataOf<ReservationView[]>((await context.request({ method: 'GET', path: `/v1/reservations?search=${code}`, token: ownerToken })).body);
    expect(list[0]).toMatchObject({ cribsNeeded: 1, childrenMonths: [null, 8] });
    const view = list[0] as ReservationView;
    const exported = RESERVATION_COLUMNS.map((column) => [column.header, column.value(view)]);
    expect(exported).toContainEqual(['Berços', 1]);
    expect(exported).toContainEqual(['Idades das crianças', '6 anos e 8 meses']);
  });

  test('more cribs than babies, months for a 3-year-old and a wrong months list are refused with 400', async () => {
    for (const party of [
      { adults: 2, children: 1, childrenAges: [5], cribsNeeded: 1 },
      { adults: 2, children: 1, childrenAges: [3], childrenMonths: [8] },
      { adults: 2, children: 1, childrenAges: [0], childrenMonths: [8, 9] },
    ]) {
      expect((await send('reservation-requests', siteBody(party))).status).toBe(400);
    }
  });

  test('the panel edits the cribs and a change of ages without cribs resets them', async () => {
    const created = await context.request({
      method: 'POST', path: '/v1/reservations', token: ownerToken,
      body: { kind: 'event', guestName: 'Maria Exemplo', guestPhone: '00999995001', checkIn: '2031-08-10', adults: 2, children: 1, childrenAges: [0], childrenMonths: [4], cribsNeeded: 1 },
    });
    expect(created.status).toBe(201);
    const { id } = dataOf<{ id: string }>(created.body);
    const kept = await context.request({ method: 'PATCH', path: `/v1/reservations/${id}`, token: ownerToken, body: { notes: 'sem mudança de pessoas' } });
    expect(dataOf<{ cribsNeeded: number; childrenMonths: (number | null)[] }>(kept.body)).toMatchObject({ cribsNeeded: 1, childrenMonths: [4] });
    const grown = await context.request({ method: 'PATCH', path: `/v1/reservations/${id}`, token: ownerToken, body: { adults: 2, children: 1, childrenAges: [7] } });
    expect(dataOf<{ cribsNeeded: number }>(grown.body).cribsNeeded).toBe(0);
  });
});

describe('welcome surprise through the API', () => {
  const WELCOME = { bookerGender: 'female', occasionKind: 'birthday', occasionNote: 'Ana', occasionDate: '2031-07-12', lovesNote: 'vinho tinto' };

  test('is optional: a booking without it works and the list says there is no surprise', async () => {
    const code = dataOf<{ code: string }>((await send('reservation-requests', siteBody({ guests: 2 }))).body).code;
    const [row] = await database.select().from(reservations).where(eq(reservations.code, code));
    expect(row).toMatchObject({ bookerGender: null, occasionKind: null, lovesNote: null });
  });

  test('site booking stores it; the list only flags a surprise, the detail has the content and the companions their gender', async () => {
    const response = await send('reservation-requests', siteBody({
      adults: 2, children: 0, childrenAges: [], ...WELCOME, companions: [{ name: 'Marta Exemplo', ageGroup: 'adult', gender: 'other' }],
    }));
    expect(response.status).toBe(201);
    const code = dataOf<{ code: string }>(response.body).code;
    const [row] = await database.select().from(reservations).where(eq(reservations.code, code));
    expect(row).toMatchObject({ bookerGender: 'female', occasionKind: 'birthday', occasionNote: 'Ana', occasionDate: '2031-07-12', lovesNote: 'vinho tinto' });
    const listBody = JSON.stringify((await context.request({ method: 'GET', path: `/v1/reservations?search=${code}`, token: ownerToken })).body);
    expect(listBody).toContain('"hasSurprise":true');
    expect(listBody).not.toContain('vinho tinto');
    expect(listBody).not.toContain('bookerGender');
    const detail = dataOf<{ welcome: Record<string, unknown>; companions: { gender: string }[] }>((await context.request({ method: 'GET', path: `/v1/reservations/${row?.id ?? ''}`, token: ownerToken })).body);
    expect(detail.welcome).toMatchObject({ bookerGender: 'female', occasionKind: 'birthday', lovesNote: 'vinho tinto' });
    expect(detail.companions[0]?.gender).toBe('other');
  });

  test('a table booking and a quote accept it too', async () => {
    const table = await send('table-bookings', {
      date: '2031-06-18', time: '12:30', adults: 2, children: 0, childrenAges: [], guestName: 'Maria Exemplo', guestPhone: '00999995002', guestEmail: null,
      guestCpf: buildValidCpf(91), acceptsPrivacy: true, notes: '', occasionKind: 'celebration', occasionNote: null,
    });
    expect(table.status).toBe(201);
    const quote = await send('quote-requests', siteBody({ guests: 2, lovesNote: 'chocolate' }));
    expect(quote.status).toBe(201);
    const [row] = await database.select().from(reservations).where(eq(reservations.code, dataOf<{ code: string }>(quote.body).code));
    expect(row?.lovesNote).toBe('chocolate');
  });

  test('invalid gender, "other" without text and a note without occasion are refused with 400', async () => {
    for (const welcome of [{ bookerGender: 'robot' }, { occasionKind: 'other' }, { occasionNote: 'Ana' }, { occasionKind: 'birthday', occasionDate: 'amanhã' }, { lovesNote: 'x'.repeat(201) }]) {
      expect((await send('reservation-requests', siteBody({ guests: 2, ...welcome }))).status).toBe(400);
    }
  });

  test('the panel can edit it, and clearing it empties the fields', async () => {
    const created = await context.request({ method: 'POST', path: '/v1/reservations', token: ownerToken, body: { kind: 'event', guestName: 'Maria Exemplo', guestPhone: '00999995003', checkIn: '2031-09-10', guests: 2, ...WELCOME } });
    const { id } = dataOf<{ id: string }>(created.body);
    const cleared = await context.request({ method: 'PATCH', path: `/v1/reservations/${id}`, token: ownerToken, body: { bookerGender: null, occasionKind: null, occasionNote: null, occasionDate: null, lovesNote: null } });
    expect(cleared.status).toBe(200);
    const [row] = await database.select().from(reservations).where(eq(reservations.id, id));
    expect(row).toMatchObject({ bookerGender: null, occasionKind: null, occasionNote: null, occasionDate: null, lovesNote: null });
  });

  test('the guest edits it on their own reservation only, and no audit entry carries its content', async () => {
    seed += 1;
    const phone = `0099999${String(5000 + seed)}`;
    const cpf = buildValidCpf(seed);
    const booked = await send('reservation-requests', { ...siteBody({ guests: 2 }), guestPhone: phone, guestCpf: cpf });
    const code = dataOf<{ code: string }>(booked.body).code;
    const cookie = await openGuestSession({ context, slug: SLUG, phone, cpf, ip: `babies-${seed}` });
    const path = `/v1/public/${SLUG}/guests/me/reservations/${code}/welcome`;
    const saved = await context.request({ method: 'PUT', path, headers: { cookie }, body: { bookerGender: 'male', occasionKind: 'honeymoon', lovesNote: 'chocolate meio amargo' } });
    expect(saved.status).toBe(200);
    expect(dataOf<{ occasionKind: string }>((await context.request({ method: 'GET', path, headers: { cookie } })).body).occasionKind).toBe('honeymoon');
    expect((await context.request({ method: 'PUT', path: `/v1/public/${SLUG}/guests/me/reservations/RES-NOPE/welcome`, headers: { cookie }, body: {} })).status).toBe(404);
    const [row] = await database.select({ id: reservations.id }).from(reservations).where(eq(reservations.code, code));
    const entries = await database.select().from(auditEvents).where(eq(auditEvents.targetId, row?.id ?? ''));
    expect(entries.some((entry) => entry.action === 'reservation.welcome_changed')).toBe(true);
    expect(JSON.stringify(entries.map((entry) => entry.metadata))).not.toMatch(/chocolate|male|honeymoon|Ana/);
  });

  test('updating through the panel never writes gender or occasion into the history', async () => {
    const created = await context.request({ method: 'POST', path: '/v1/reservations', token: ownerToken, body: { kind: 'event', guestName: 'Maria Exemplo', guestPhone: '00999995004', checkIn: '2031-09-20', guests: 2, ...WELCOME } });
    const { id } = dataOf<{ id: string }>(created.body);
    await context.request({ method: 'PATCH', path: `/v1/reservations/${id}`, token: ownerToken, body: { occasionKind: 'honeymoon', occasionNote: null, lovesNote: 'chocolate', notes: 'x' } });
    const entries = await database.select().from(auditEvents).where(eq(auditEvents.targetId, id));
    expect(JSON.stringify(entries.map((entry) => entry.metadata))).not.toMatch(/chocolate|vinho|honeymoon|birthday|female/);
  });
});
