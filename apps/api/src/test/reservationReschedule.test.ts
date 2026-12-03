// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { reservations, tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';
import { addDaysToIso, readLocalClock } from '@/shared/time/dates';

import { buildValidCpf } from './cpfFixture';
import { createTestContext, dataOf, openGuestSession, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

setDefaultTimeout(30_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const TODAY = readLocalClock({ now: new Date(), timezone: 'America/Sao_Paulo' }).date;
const inDays = (days: number): string => addDaysToIso({ isoDate: TODAY, days });
const WEEKDAY_ENTRIES = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, opensAt: '11:00', closesAt: '15:00' }));

type Change = { field: string; from?: string | number | null; to?: string | number | null };
type HistoryEntry = { action: string; actorName: string | null; metadata: { origin?: string; changes?: Change[]; changeNumber?: number } };
type Booked = { id: string; code: string; cookie: string };
type State = { isAllowed: boolean; reason?: string; changesUsed: number; maximumChanges: number; minimumDays: number; lastChangeDate: string };
type Notice = { category: string; title: string; body: string; payload: { link?: string } };

let context: TestContext;
let ownerToken = '';
let tenantId = '';
let packageId = '';
let seed = 0;

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
  const [tenant] = await database.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, SLUG));
  tenantId = tenant?.id ?? '';
  const input = { category: 'lodging' as const, priceCents: 45_000, priceNote: '', includes: '', capacity: '6', notes: '', position: 0, isPaused: false };
  packageId = (await new PackagesService(createReservadaCatalogModule(database)).create({ tenantId, input: { ...input, name: 'Chalé Troca de Data' } })).id;
  await context.request({ method: 'PUT', path: '/v1/settings/business-hours', token: ownerToken, body: { entries: WEEKDAY_ENTRIES } });
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

async function bookStay(params: { readonly checkIn: string; readonly checkOut: string; readonly guests?: number }): Promise<Booked> {
  seed += 1;
  const response = await context.request({
    method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: `resched-${seed}`,
    body: {
      kind: 'lodging', packageId, guestName: 'Hóspede Fictício', guestPhone: `0099999${String(3000 + seed)}`, guestEmail: null,
      checkIn: params.checkIn, checkOut: params.checkOut, guests: params.guests ?? 2, notes: '', guestCpf: buildValidCpf(900 + seed), acceptsPrivacy: true,
    },
  });
  expect(response.status).toBe(201);
  return toBooked({ response, phone: `0099999${String(3000 + seed)}`, cpf: buildValidCpf(900 + seed), ip: `resched-${seed}` });
}

async function bookTable(params: { readonly date: string; readonly time: string }): Promise<Booked> {
  seed += 1;
  const response = await context.request({
    method: 'POST', path: `/v1/public/${SLUG}/table-bookings`, ip: `resched-${seed}`,
    body: { guestName: 'Hóspede Fictício', guestPhone: `0099999${String(3000 + seed)}`, guestCpf: buildValidCpf(900 + seed), date: params.date, time: params.time, people: 4, notes: '', acceptsPrivacy: true },
  });
  expect(response.status).toBe(201);
  return toBooked({ response, phone: `0099999${String(3000 + seed)}`, cpf: buildValidCpf(900 + seed), ip: `resched-${seed}` });
}

async function toBooked(params: { readonly response: { body: Record<string, unknown> }; readonly phone: string; readonly cpf: string; readonly ip: string }): Promise<Booked> {
  const { response } = params;
  const code = dataOf<{ code: string }>(response.body).code;
  const cookie = await openGuestSession({ context, slug: SLUG, phone: params.phone, cpf: params.cpf, ip: params.ip });
  const [row] = await database.select({ id: reservations.id }).from(reservations).where(eq(reservations.code, code));
  return { id: row?.id ?? '', code, cookie };
}

const path = (booked: Booked): string => `/v1/public/${SLUG}/guests/me/reservations/${booked.code}/reschedule`;
const move = (booked: Booked, body: Record<string, unknown>, cookie = booked.cookie) => context.request({ method: 'POST', path: path(booked), headers: { cookie }, body, ip: `move-${booked.code}` });
const moveStay = (booked: Booked, checkIn: string, checkOut: string, cookie = booked.cookie) => move(booked, { checkIn, checkOut }, cookie);
const confirm = (booked: Booked) => context.request({ method: 'POST', path: `/v1/reservations/${booked.id}/status`, token: ownerToken, body: { status: 'confirmed', note: '' } });
const detailOf = async (booked: Booked) => dataOf<{ checkIn: string; checkOut: string | null; reservedTime: string | null; status: string; history: HistoryEntry[] }>(
  (await context.request({ method: 'GET', path: `/v1/reservations/${booked.id}`, token: ownerToken })).body,
);
const errorCode = (body: Record<string, unknown>): string => (body['error'] as { code?: string } | undefined)?.code ?? '';
const setRules = (guestRescheduleMinDays: number, guestRescheduleMaxChanges: number) =>
  context.request({ method: 'PUT', path: '/v1/company/reservation-rules', token: ownerToken, body: { guestRescheduleMinDays, guestRescheduleMaxChanges } });

describe('history with before and after (staff edits)', () => {
  test('a staff edit stores the field-by-field diff and origin, with no values for notes, phone or e-mail', async () => {
    const booked = await bookStay({ checkIn: inDays(40), checkOut: inDays(42), guests: 2 });
    const edit = await context.request({
      method: 'PATCH', path: `/v1/reservations/${booked.id}`, token: ownerToken,
      body: { checkIn: inDays(50), checkOut: inDays(52), guests: 4, guestName: 'Outro Nome Fictício', notes: 'texto livre sigiloso', guestPhone: '(00) 98888-1234', guestEmail: 'novo@exemplo.local' },
    });
    expect(edit.status).toBe(200);
    const updated = (await detailOf(booked)).history.find((entry) => entry.action === 'reservation.updated');
    expect(updated?.metadata.origin).toBe('panel');
    const changes = updated?.metadata.changes ?? [];
    expect(changes).toContainEqual({ field: 'checkIn', from: inDays(40), to: inDays(50) });
    expect(changes).toContainEqual({ field: 'checkOut', from: inDays(42), to: inDays(52) });
    expect(changes).toContainEqual({ field: 'guests', from: 2, to: 4 });
    expect(changes).toContainEqual({ field: 'guestName', from: 'Hóspede Fictício', to: 'Outro Nome Fictício' });
    for (const hidden of ['notes', 'guestPhone', 'guestEmail']) expect(changes).toContainEqual({ field: hidden });
    const serialized = JSON.stringify(updated);
    for (const secret of ['sigiloso', '98888', 'novo@exemplo']) expect(serialized).not.toContain(secret);
  });

  test('an edit that changes nothing lists no field, and a status change carries its own line', async () => {
    const booked = await bookStay({ checkIn: inDays(60), checkOut: inDays(62) });
    await context.request({ method: 'PATCH', path: `/v1/reservations/${booked.id}`, token: ownerToken, body: { guests: 2 } });
    expect((await detailOf(booked)).history.find((entry) => entry.action === 'reservation.updated')?.metadata.changes).toEqual([]);
    expect((await confirm(booked)).status).toBe(200);
    const status = (await detailOf(booked)).history.find((entry) => entry.action === 'reservation.status_changed');
    expect(status?.metadata.changes).toEqual([{ field: 'status', from: 'pending', to: 'confirmed' }]);
    expect(status?.metadata.origin).toBe('panel');
  });
});

describe('guest changes the dates of a stay', () => {
  test('moves a pending request to free dates, keeps it pending, counts the change, records the diff with origin guest and tells the team', async () => {
    const booked = await bookStay({ checkIn: inDays(30), checkOut: inDays(32) });
    const moved = await moveStay(booked, inDays(35), inDays(38));
    expect(moved.status).toBe(200);
    expect(dataOf<{ checkIn: string; checkOut: string; status: string; state: State }>(moved.body)).toMatchObject({ checkIn: inDays(35), checkOut: inDays(38), status: 'pending', state: { changesUsed: 1, isAllowed: true } });
    const detail = await detailOf(booked);
    expect(detail).toMatchObject({ checkIn: inDays(35), checkOut: inDays(38), status: 'pending' });
    const entry = detail.history.find((item) => item.action === 'reservation.rescheduled_by_guest');
    expect(entry?.metadata.origin).toBe('guest');
    expect(entry?.metadata.changes).toEqual([{ field: 'checkIn', from: inDays(30), to: inDays(35) }, { field: 'checkOut', from: inDays(32), to: inDays(38) }]);
    const notices = dataOf<Notice[]>((await context.request({ method: 'GET', path: '/v1/notifications', token: ownerToken })).body);
    const notice = notices.find((item) => item.title === `Hóspede trocou a data · ${booked.code}`);
    expect(notice?.category).toBe('reservation');
    expect(notice?.payload.link).toBe(`/reservas?q=${booked.code}`);
  });

  test('a confirmed reservation stays confirmed, and a stay may overlap its own old nights', async () => {
    const booked = await bookStay({ checkIn: inDays(70), checkOut: inDays(73) });
    expect((await confirm(booked)).status).toBe(200);
    const moved = await moveStay(booked, inDays(71), inDays(74));
    expect(moved.status).toBe(200);
    expect((await detailOf(booked)).status).toBe('confirmed');
  });

  test('refuses nights held by a confirmed reservation and by the pending request of someone else, but accepts back-to-back days', async () => {
    const confirmed = await bookStay({ checkIn: inDays(100), checkOut: inDays(103) });
    expect((await confirm(confirmed)).status).toBe(200);
    await bookStay({ checkIn: inDays(110), checkOut: inDays(113) });
    const mover = await bookStay({ checkIn: inDays(90), checkOut: inDays(92) });
    for (const [checkIn, checkOut] of [[inDays(101), inDays(104)], [inDays(99), inDays(101)], [inDays(111), inDays(112)], [inDays(109), inDays(114)]] as const) {
      const refused = await moveStay(mover, checkIn, checkOut);
      expect(refused.status).toBe(409);
      expect(errorCode(refused.body)).toBe('RESERVATION_DATES_UNAVAILABLE');
    }
    expect((await detailOf(mover)).checkIn).toBe(inDays(90));
    expect((await moveStay(mover, inDays(103), inDays(105))).status).toBe(200);
    expect((await moveStay(mover, inDays(108), inDays(110))).status).toBe(200);
  });

  test('the options list the occupied ranges of the unit (confirmed and pending of others) without names, and not the guest own stay', async () => {
    const other = await bookStay({ checkIn: inDays(200), checkOut: inDays(203) });
    const mover = await bookStay({ checkIn: inDays(210), checkOut: inDays(212) });
    const options = await context.request({ method: 'GET', path: path(mover), headers: { cookie: mover.cookie }, ip: 'options-1' });
    expect(options.status).toBe(200);
    const body = dataOf<{ state: State; occupiedRanges: { from: string; to: string }[] }>(options.body);
    expect(body.state.isAllowed).toBe(true);
    expect(body.occupiedRanges).toContainEqual({ from: inDays(200), to: inDays(203) });
    expect(body.occupiedRanges.some((range) => range.from === inDays(210))).toBe(false);
    expect(JSON.stringify(options.body)).not.toContain(other.code);
  });

  test('two guests heading for the same free dates at once: exactly one gets them', async () => {
    const first = await bookStay({ checkIn: inDays(300), checkOut: inDays(302) });
    const second = await bookStay({ checkIn: inDays(310), checkOut: inDays(312) });
    const results = await Promise.all([moveStay(first, inDays(320), inDays(323)), moveStay(second, inDays(321), inDays(324))]);
    expect(results.map((result) => result.status).sort()).toEqual([200, 409]);
  });

  test('refuses an unchanged range, a past date and an inverted range', async () => {
    const booked = await bookStay({ checkIn: inDays(400), checkOut: inDays(402) });
    expect((await moveStay(booked, inDays(400), inDays(402))).status).toBe(400);
    expect((await moveStay(booked, inDays(-3), inDays(-1))).status).toBe(400);
    expect((await moveStay(booked, inDays(405), inDays(405))).status).toBe(400);
    expect((await move(booked, { checkIn: inDays(405) })).status).toBe(400);
  });
});

describe('deadline, limit and settings', () => {
  test('too close to check-in is refused with RESCHEDULE_TOO_LATE, and the state explains it', async () => {
    const booked = await bookStay({ checkIn: inDays(1), checkOut: inDays(3) });
    const refused = await moveStay(booked, inDays(20), inDays(22));
    expect(refused.status).toBe(409);
    expect(errorCode(refused.body)).toBe('RESCHEDULE_TOO_LATE');
    const states = dataOf<Record<string, State>>((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/guests/me/reschedule-states`, headers: { cookie: booked.cookie }, ip: 'states-1' })).body);
    expect(states[booked.code]).toMatchObject({ isAllowed: false, reason: 'too_late', minimumDays: 2, lastChangeDate: inDays(-1) });
  });

  test('exactly on the last allowed day still works', async () => {
    const booked = await bookStay({ checkIn: inDays(2), checkOut: inDays(4) });
    expect((await moveStay(booked, inDays(20), inDays(22))).status).toBe(200);
  });

  test('the third change is refused with RESCHEDULE_LIMIT_REACHED (default 2 per reservation)', async () => {
    const booked = await bookStay({ checkIn: inDays(500), checkOut: inDays(502) });
    expect((await moveStay(booked, inDays(510), inDays(512))).status).toBe(200);
    expect((await moveStay(booked, inDays(520), inDays(522))).status).toBe(200);
    const refused = await moveStay(booked, inDays(530), inDays(532));
    expect(refused.status).toBe(409);
    expect(errorCode(refused.body)).toBe('RESCHEDULE_LIMIT_REACHED');
    expect((await detailOf(booked)).checkIn).toBe(inDays(520));
  });

  test('the company settings change the rule; zero changes turns it off', async () => {
    const company = dataOf<{ reservationRules: { guestRescheduleMinDays: number; guestRescheduleMaxChanges: number } }>((await context.request({ method: 'GET', path: '/v1/company', token: ownerToken })).body);
    expect(company.reservationRules).toEqual({ guestRescheduleMinDays: 2, guestRescheduleMaxChanges: 2 });
    expect((await setRules(10, 1)).status).toBe(200);
    try {
      const soon = await bookStay({ checkIn: inDays(8), checkOut: inDays(10) });
      expect(errorCode((await moveStay(soon, inDays(600), inDays(602))).body)).toBe('RESCHEDULE_TOO_LATE');
      const later = await bookStay({ checkIn: inDays(15), checkOut: inDays(17) });
      expect((await moveStay(later, inDays(610), inDays(612))).status).toBe(200);
      expect(errorCode((await moveStay(later, inDays(620), inDays(622))).body)).toBe('RESCHEDULE_LIMIT_REACHED');
      expect((await setRules(2, 0)).status).toBe(200);
      const off = await bookStay({ checkIn: inDays(30), checkOut: inDays(32) });
      expect(errorCode((await moveStay(off, inDays(640), inDays(642))).body)).toBe('RESCHEDULE_LIMIT_REACHED');
    } finally {
      expect((await setRules(2, 2)).status).toBe(200);
    }
  });

  test('rejects out-of-range settings', async () => {
    expect((await setRules(-1, 2)).status).toBe(400);
    expect((await setRules(2, 11)).status).toBe(400);
    expect((await setRules(61, 2)).status).toBe(400);
  });

  test('cancelled and refused reservations cannot be moved', async () => {
    const booked = await bookStay({ checkIn: inDays(700), checkOut: inDays(702) });
    await context.request({ method: 'POST', path: `/v1/reservations/${booked.id}/status`, token: ownerToken, body: { status: 'cancelled', note: '' } });
    const refused = await moveStay(booked, inDays(710), inDays(712));
    expect(refused.status).toBe(409);
    expect(errorCode(refused.body)).toBe('RESCHEDULE_NOT_ALLOWED');
  });
});

describe('frozen price', () => {
  test('a confirmed reservation with a fixed price cannot be moved by the guest, and the state says so; one without a fixed price still can', async () => {
    const frozen = await bookStay({ checkIn: inDays(720), checkOut: inDays(722) });
    await confirm(frozen);
    await database.update(reservations).set({ listPriceCents: 90_000 }).where(eq(reservations.id, frozen.id));
    const refused = await moveStay(frozen, inDays(730), inDays(732));
    expect(refused.status).toBe(409);
    expect(errorCode(refused.body)).toBe('RESCHEDULE_NOT_ALLOWED');
    expect((await detailOf(frozen)).checkIn).toBe(inDays(720));
    const guestView = await context.request({ method: 'GET', path: path(frozen), headers: { cookie: frozen.cookie }, ip: 'frozen-state-1' });
    expect(dataOf<{ state: State }>(guestView.body).state).toMatchObject({ isAllowed: false, reason: 'price_fixed' });
    const free = await bookStay({ checkIn: inDays(740), checkOut: inDays(742) });
    await confirm(free);
    expect((await moveStay(free, inDays(750), inDays(752))).status).toBe(200);
  });
});

describe('object-level access', () => {
  test('another guest, a missing code and no session get 404, 404 and 401', async () => {
    const mine = await bookStay({ checkIn: inDays(800), checkOut: inDays(802) });
    const stranger = await bookStay({ checkIn: inDays(810), checkOut: inDays(812) });
    expect((await moveStay(mine, inDays(820), inDays(822), stranger.cookie)).status).toBe(404);
    expect((await context.request({ method: 'GET', path: path(mine), headers: { cookie: stranger.cookie }, ip: 'bola-1' })).status).toBe(404);
    expect((await context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests/me/reservations/RES-NOPE/reschedule`, headers: { cookie: mine.cookie }, body: { checkIn: inDays(820), checkOut: inDays(822) }, ip: 'bola-2' })).status).toBe(404);
    expect((await context.request({ method: 'POST', path: path(mine), body: { checkIn: inDays(820), checkOut: inDays(822) }, ip: 'bola-3' })).status).toBe(401);
    expect((await detailOf(mine)).checkIn).toBe(inDays(800));
  });
});

describe('guest changes the day and time of a table', () => {
  test('moves to another open day and time, and refuses a time outside the hours', async () => {
    const booked = await bookTable({ date: inDays(30), time: '12:00' });
    const outside = await move(booked, { checkIn: inDays(31), time: '19:00' });
    expect(outside.status).toBe(400);
    const moved = await move(booked, { checkIn: inDays(31), time: '13:30' });
    expect(moved.status).toBe(200);
    expect(dataOf<{ checkIn: string; checkOut: string | null; reservedTime: string }>(moved.body)).toMatchObject({ checkIn: inDays(31), checkOut: null, reservedTime: '13:30' });
    const entry = (await detailOf(booked)).history.find((item) => item.action === 'reservation.rescheduled_by_guest');
    expect(entry?.metadata.changes).toEqual([{ field: 'checkIn', from: inDays(30), to: inDays(31) }, { field: 'reservedTime', from: '12:00', to: '13:30' }]);
  });

  test('a table needs its time, and the same slot is refused', async () => {
    const booked = await bookTable({ date: inDays(40), time: '12:00' });
    expect((await move(booked, { checkIn: inDays(41) })).status).toBe(400);
    expect((await move(booked, { checkIn: inDays(40), time: '12:00' })).status).toBe(400);
  });
});
