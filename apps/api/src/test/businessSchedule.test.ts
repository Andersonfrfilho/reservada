// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq, sql } from 'drizzle-orm';

import { database } from '@/infra/database/connection';
import { MIGRATIONS_FOLDER } from '@/infra/database/migrate';
import type { BusinessException, BusinessHoursEntry } from '@/infra/database/schema';
import { tenants } from '@/infra/database/schema';
import { describeBusinessHours, toModuleBusinessHours } from '@/modules/bot/shared/businessHours';
import { checkTableSlot, listTablePeriods } from '@/modules/reservations/tableBookingHours';
import { findIntervalProblem, isOpenAt, resolveBusinessDay } from '@/modules/tenants/shared/businessSchedule';

import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

setDefaultTimeout(30_000);

const TIMEZONE = 'America/Sao_Paulo';
// 2027-03-01 is a Monday; Brazil has no daylight saving time since 2019, so local = UTC-3.
const MONDAY = '2027-03-01';
const entries: BusinessHoursEntry[] = [
  { weekday: 1, opensAt: '08:00', closesAt: '12:00' },
  { weekday: 1, opensAt: '14:00', closesAt: '18:00' },
  { weekday: 2, opensAt: '09:00', closesAt: '17:00' },
];
const exceptions: BusinessException[] = [
  { date: '2027-03-08', kind: 'closed', label: 'Feriado', intervals: [] },
  { date: '2027-03-15', kind: 'special', label: 'Véspera', intervals: [{ opensAt: '10:00', closesAt: '13:00' }] },
];

function at(date: string, time: string): Date {
  return new Date(`${date}T${time}:00-03:00`);
}

function open(date: string, time: string): boolean {
  return isOpenAt({ entries, exceptions, timezone: TIMEZONE, now: at(date, time) });
}

describe('interval validation', () => {
  test('start before end, ascending order and no overlap; touching ends are accepted', () => {
    expect(findIntervalProblem([{ opensAt: '08:00', closesAt: '12:00' }, { opensAt: '14:00', closesAt: '18:00' }])).toBeUndefined();
    expect(findIntervalProblem([{ opensAt: '08:00', closesAt: '12:00' }, { opensAt: '12:00', closesAt: '18:00' }])).toBeUndefined();
    expect(findIntervalProblem([{ opensAt: '12:00', closesAt: '08:00' }])).toContain('depois da abertura');
    expect(findIntervalProblem([{ opensAt: '09:00', closesAt: '09:00' }])).toContain('depois da abertura');
    expect(findIntervalProblem([{ opensAt: '14:00', closesAt: '18:00' }, { opensAt: '08:00', closesAt: '12:00' }])).toContain('em ordem');
    expect(findIntervalProblem([{ opensAt: '08:00', closesAt: '13:00' }, { opensAt: '12:00', closesAt: '18:00' }])).toContain('sobrepor');
  });
});

describe('open/closed resolution', () => {
  test('weekly intervals: the opening minute is open, the closing minute is closed, the break is closed', () => {
    expect(open(MONDAY, '07:59')).toBe(false);
    expect(open(MONDAY, '08:00')).toBe(true);
    expect(open(MONDAY, '11:59')).toBe(true);
    expect(open(MONDAY, '12:00')).toBe(false);
    expect(open(MONDAY, '13:59')).toBe(false);
    expect(open(MONDAY, '14:00')).toBe(true);
    expect(open(MONDAY, '17:59')).toBe(true);
    expect(open(MONDAY, '18:00')).toBe(false);
    expect(open('2027-03-03', '10:00')).toBe(false);
  });

  test('a closed exception wins over the weekly hours; a special one replaces them', () => {
    expect(open('2027-03-08', '10:00')).toBe(false);
    expect(resolveBusinessDay({ entries, exceptions, date: '2027-03-08' })).toMatchObject({ isClosed: true, source: 'exception', label: 'Feriado' });
    expect(open('2027-03-15', '09:59')).toBe(false);
    expect(open('2027-03-15', '10:00')).toBe(true);
    expect(open('2027-03-15', '12:59')).toBe(true);
    expect(open('2027-03-15', '13:00')).toBe(false);
    expect(open('2027-03-15', '15:00')).toBe(false);
    expect(open('2027-03-22', '12:30')).toBe(false);
    expect(open('2027-03-22', '10:00')).toBe(true);
  });

  test('uses the tenant clock: late evening UTC is still the same local day', () => {
    expect(isOpenAt({ entries, exceptions, timezone: TIMEZONE, now: new Date('2027-03-01T20:59:00Z') })).toBe(true);
    expect(isOpenAt({ entries, exceptions, timezone: TIMEZONE, now: new Date('2027-03-01T21:00:00Z') })).toBe(false);
  });

  test('table booking follows intervals and exceptions; no hours at all is unrestricted', () => {
    const check = (date: string, time: string) => checkTableSlot({ businessHours: entries, exceptions, date, time });
    expect(check(MONDAY, '12:30')).toBe('outside-hours');
    expect(check(MONDAY, '14:30')).toBe('ok');
    expect(check('2027-03-08', '10:00')).toBe('closed-day');
    expect(check('2027-03-15', '11:00')).toBe('ok');
    expect(checkTableSlot({ businessHours: [], date: MONDAY, time: '03:00' })).toBe('ok');
  });

  test('configured periods are the availability: offered even after closing, only on open days', () => {
    const tableSlots = [{ label: 'Almoço', times: ['11:00', '14:30'] }, { label: 'Jantar', times: ['19:00', '20:00'] }, { label: 'Sexta', times: ['21:00'], weekdays: [5] }];
    const check = (date: string, time: string) => checkTableSlot({ businessHours: entries, exceptions, tableSlots, date, time });
    expect(check(MONDAY, '20:00')).toBe('ok');
    expect(check(MONDAY, '14:00')).toBe('outside-hours');
    expect(check(MONDAY, '21:00')).toBe('outside-hours');
    expect(check('2027-03-08', '19:00')).toBe('closed-day');
    expect(listTablePeriods({ businessHours: entries, exceptions, tableSlots, date: MONDAY })?.map((period) => period.label)).toEqual(['Almoço', 'Jantar']);
    expect(listTablePeriods({ businessHours: entries, exceptions, tableSlots: [], date: MONDAY })).toBeUndefined();
  });

});

describe('bridge to the WhatsApp module', () => {
  const bridge = (date: string, time: string) => toModuleBusinessHours({ timezone: TIMEZONE, entries, exceptions, now: at(date, time) });

  test('weekly windows repeat per weekday and closed dates are listed', () => {
    const hours = bridge(MONDAY, '10:00');
    expect(hours.windows.filter((window) => window.weekday === 1)).toHaveLength(2);
    expect(hours.closedDates).toEqual(['2027-03-08']);
  });

  test('on a special date only that day is replaced', () => {
    const hours = bridge('2027-03-15', '10:00');
    expect(hours.windows.filter((window) => window.weekday === 1)).toEqual([{ weekday: 1, start: '10:00', end: '13:00' }]);
    expect(hours.windows.filter((window) => window.weekday === 2)).toHaveLength(1);
  });

  test('the robot text lists the breaks', () => {
    expect(describeBusinessHours(entries)).toBe('segunda, das 8h às 12h e das 14h às 18h; terça, das 9h às 17h');
    expect(describeBusinessHours([{ weekday: 1, opensAt: '09:00', closesAt: '17:00' }, { weekday: 2, opensAt: '09:00', closesAt: '17:00' }, { weekday: 3, opensAt: '09:00', closesAt: '17:00' }])).toBe('de segunda a quarta, das 9h às 17h');
  });
});

describe('API and old data', () => {
  let context: TestContext;
  let ownerToken: string;

  beforeAll(async () => {
    context = await createTestContext();
    ownerToken = await context.loginAsOwner();
  }, 30_000);

  afterAll(async () => {
    await context.stop();
  }, HOOK_TIMEOUT_MILLISECONDS);

  const put = (body: unknown) => context.request({ method: 'PUT', path: '/v1/settings/business-hours', token: ownerToken, body });

  test('saves several intervals and exceptions; refuses overlap, disorder, inverted ranges and repeated dates', async () => {
    const saved = await put({ entries, exceptions });
    expect(saved.status).toBe(200);
    const read = dataOf<{ entries: BusinessHoursEntry[]; exceptions: BusinessException[] }>((await context.request({ method: 'GET', path: '/v1/settings/business-hours', token: ownerToken })).body);
    expect(read.entries).toEqual(entries);
    expect(read.exceptions).toEqual(exceptions);
    expect((await put({ entries: [entries[0], { weekday: 1, opensAt: '11:00', closesAt: '13:00' }] })).status).toBe(400);
    expect((await put({ entries: [entries[1], entries[0]] })).status).toBe(400);
    expect((await put({ entries: [{ weekday: 1, opensAt: '18:00', closesAt: '08:00' }] })).status).toBe(400);
    expect((await put({ entries, exceptions: [exceptions[0], exceptions[0]] })).status).toBe(400);
    expect((await put({ entries, exceptions: [{ date: '2027-04-01', kind: 'special', label: '', intervals: [] }] })).status).toBe(400);
    expect((await put({ entries, exceptions: [{ date: '2027-02-30', kind: 'closed', label: '', intervals: [] }] })).status).toBe(400);
  });

  test('a client that only sends the weekly entries keeps the saved exceptions', async () => {
    await put({ entries, exceptions });
    expect((await put({ entries: [entries[2]] })).status).toBe(200);
    const read = dataOf<{ exceptions: BusinessException[] }>((await context.request({ method: 'GET', path: '/v1/settings/business-hours', token: ownerToken })).body);
    expect(read.exceptions).toEqual(exceptions);
  });

  test('public contract: weekly intervals, resolved days, today and openNow, no login', async () => {
    await put({ entries, exceptions });
    const [tenant] = await database.select({ slug: tenants.slug }).from(tenants).limit(1);
    const response = await context.request({ method: 'GET', path: `/v1/public/${tenant?.slug}/business-hours?from=2027-03-07&to=2027-03-09`, ip: 'hours-public' });
    expect(response.status).toBe(200);
    const body = dataOf<{ timezone: string; openNow: boolean; weekly: { weekday: number; intervals: unknown[] }[]; days: { date: string; isClosed: boolean; source: string; label: string; intervals: unknown[] }[] }>(response.body);
    expect(body.timezone).toBe(TIMEZONE);
    expect(body.weekly).toHaveLength(7);
    expect(body.weekly[1]?.intervals).toHaveLength(2);
    expect(body.days.map((day) => day.date)).toEqual(['2027-03-07', '2027-03-08', '2027-03-09']);
    expect(body.days[1]).toMatchObject({ isClosed: true, source: 'exception', label: 'Feriado', intervals: [] });
    expect(body.days[2]).toMatchObject({ isClosed: false, source: 'weekly' });
    expect((await context.request({ method: 'GET', path: `/v1/public/${tenant?.slug}/business-hours?from=2027-03-01&to=2027-08-01`, ip: 'hours-public' })).status).toBe(400);
  });

  test('migration 0013 over a tenant saved before it: old single intervals stay and resolve the same, exceptions start empty', async () => {
    const legacy = [{ weekday: 1, opensAt: '09:00', closesAt: '17:00' }, { weekday: 5, opensAt: '10:00', closesAt: '14:00' }];
    await database.execute(sql`ALTER TABLE tenants DROP COLUMN business_exceptions`);
    await database.execute(sql`INSERT INTO tenants (slug, name, site_settings, business_hours) VALUES ('legado-horario', 'Legado', '{}'::jsonb, ${JSON.stringify(legacy)}::jsonb)`);
    const statements = readFileSync(join(MIGRATIONS_FOLDER, '0013_business_hours_exceptions.sql'), 'utf8').split('--> statement-breakpoint');
    for (const statement of statements) await database.execute(sql.raw(statement));
    const [row] = await database.select().from(tenants).where(eq(tenants.slug, 'legado-horario'));
    expect(row?.businessHours).toEqual(legacy);
    expect(row?.businessExceptions).toEqual([]);
    expect(resolveBusinessDay({ entries: row?.businessHours ?? [], exceptions: row?.businessExceptions ?? [], date: MONDAY }).intervals).toEqual([{ opensAt: '09:00', closesAt: '17:00' }]);
    await database.delete(tenants).where(eq(tenants.slug, 'legado-horario'));
  });
});
