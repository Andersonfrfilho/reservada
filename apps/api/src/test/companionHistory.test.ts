// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { reservations } from '@/infra/database/schema';
import { dedupeCompanionHistory, MAXIMUM_COMPANION_HISTORY, normalizeHistoryName } from '@/shared/booking/companionHistory';

import { buildValidCpf } from './cpfFixture';
import { createTestContext, dataOf, openGuestSession, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

setDefaultTimeout(30_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const HISTORY_PATH = `/v1/public/${SLUG}/guests/me/companions-history`;

type HistoryItem = { name: string; ageGroup: string; birthDate?: string; gender?: string; dietaryRestriction?: string };
type Booked = { id: string; code: string; cookie: string };

let context: TestContext;
let ownerToken: string;
let seed = 900;

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

function newIdentity(): { phone: string; cpf: string; ip: string } {
  seed += 1;
  return { phone: `0099999${String(3000 + seed)}`, cpf: buildValidCpf(seed), ip: `history-${seed}` };
}

async function book(identity: { phone: string; cpf: string; ip: string }, party: { adults: number; children: number; childrenAges?: number[] }, existingCookie?: string): Promise<Booked> {
  const response = await context.request({
    method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: identity.ip,
    body: { kind: 'event', guestName: 'Hóspede Teste', guestPhone: identity.phone, guestEmail: null, checkIn: '2031-03-10', checkOut: null, ...party, notes: '', guestCpf: identity.cpf, acceptsPrivacy: true },
  });
  expect(response.status).toBe(201);
  const code = dataOf<{ code: string }>(response.body).code;
  const cookie = existingCookie ?? await openGuestSession({ context, slug: SLUG, phone: identity.phone, cpf: identity.cpf, ip: identity.ip });
  const [row] = await database.select({ id: reservations.id }).from(reservations).where(eq(reservations.code, code));
  return { id: row?.id ?? '', code, cookie };
}

const staffPut = (booked: Booked, companions: unknown[]) => context.request({ method: 'PUT', path: `/v1/reservations/${booked.id}/companions`, token: ownerToken, body: { companions } });
const readHistory = (cookie?: string) => context.request({ method: 'GET', path: HISTORY_PATH, ...(cookie === undefined ? {} : { headers: { cookie } }) });

describe('companions history of the logged guest', () => {
  test('lists the people of the own reservations, once each by name, newest stay first, without documents or phones', async () => {
    const identity = newIdentity();
    const first = await book(identity, { adults: 2, children: 1, childrenAges: [6] });
    await staffPut(first, [
      { name: 'Marta Exemplo', ageGroup: 'adult', dietaryNotes: 'Sem glúten', notes: 'nota privada', gender: 'female', birthDate: '1985-04-12' },
      { name: 'Davi Exemplo', ageGroup: 'child', childAge: 6, birthDate: '2025-01-20' },
    ]);
    await Bun.sleep(20);
    const second = await book(identity, { adults: 3, children: 0 }, first.cookie);
    await staffPut(second, [{ name: 'marta  exemplo', ageGroup: 'adult' }, { name: 'Joana Exemplo', ageGroup: 'adult', dietaryNotes: 'Vegana' }]);
    const response = await readHistory(second.cookie);
    expect(response.status).toBe(200);
    const items = dataOf<HistoryItem[]>(response.body);
    expect(items.map((item) => item.name)).toEqual(['Marta Exemplo', 'Joana Exemplo', 'Davi Exemplo']);
    expect(items.filter((item) => normalizeHistoryName(item.name) === 'marta exemplo')).toHaveLength(1);
    const davi = items.find((item) => item.name === 'Davi Exemplo');
    expect(davi).toMatchObject({ ageGroup: 'child', birthDate: '2025-01-20' });
    expect(items.find((item) => item.name === 'Joana Exemplo')).toMatchObject({ ageGroup: 'adult', dietaryRestriction: 'Vegana' });
    const keys = new Set(items.flatMap((item) => Object.keys(item)));
    expect([...keys].every((key) => ['name', 'ageGroup', 'birthDate', 'gender', 'dietaryRestriction'].includes(key))).toBe(true);
    expect(JSON.stringify(items)).not.toContain('nota privada');
  });

  test('BOLA: another guest never sees these people, and no session or a staff token gets 401', async () => {
    const owner = newIdentity();
    const booked = await book(owner, { adults: 2, children: 0 });
    await staffPut(booked, [{ name: 'Pessoa Privada Exemplo', ageGroup: 'adult' }]);
    const stranger = await book(newIdentity(), { adults: 2, children: 0 });
    const strangerView = dataOf<HistoryItem[]>((await readHistory(stranger.cookie)).body);
    expect(JSON.stringify(strangerView)).not.toContain('Pessoa Privada Exemplo');
    expect(strangerView).toEqual([]);
    expect(dataOf<HistoryItem[]>((await readHistory(booked.cookie)).body).map((item) => item.name)).toEqual(['Pessoa Privada Exemplo']);
    expect((await readHistory()).status).toBe(401);
    expect((await context.request({ method: 'GET', path: HISTORY_PATH, token: ownerToken })).status).toBe(401);
  });
});

describe('dedupeCompanionHistory', () => {
  const entry = (name: string, ageGroup: 'adult' | 'child' = 'adult') => ({ name, ageGroup });

  test('keeps the first (newest) of each normalized name, ignoring accents, case and spacing', () => {
    const result = dedupeCompanionHistory({ entries: [entry('João  da Silva'), entry('joao da silva'), entry('Ana', 'child'), entry('ANA')] });
    expect(result.map((item) => item.name)).toEqual(['João  da Silva', 'Ana']);
    expect(result[1]?.ageGroup).toBe('child');
  });

  test('drops blank names and stops at the limit', () => {
    const many = Array.from({ length: 50 }, (_unused, index) => entry(`Pessoa ${index}`));
    expect(dedupeCompanionHistory({ entries: [entry('  '), ...many] })).toHaveLength(MAXIMUM_COMPANION_HISTORY);
  });
});
