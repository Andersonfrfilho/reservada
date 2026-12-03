// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { auditEvents, tenantHolidays } from '@/infra/database/schema';
import { HolidayCalendarProvider } from '@/modules/holidays/holidayCalendar.provider';
import { TenantHolidaysService, type TenantHoliday } from '@/modules/holidays/tenantHolidays.service';
import { TenantsService } from '@/modules/tenants/tenants.service';

import { buildExtraTenantParams, createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

setDefaultTimeout(30_000);

const PATH = '/v1/company/holidays';
let context: TestContext;
let ownerToken = '';
let managerToken = '';
let tenantId = '';

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
  const password = 'senha-forte-123';
  await context.request({ method: 'POST', path: '/v1/staff', token: ownerToken, body: { name: 'Gerente', email: 'gerente-feriados@teste.local', role: 'manager', password } });
  const login = await context.request({ method: 'POST', path: '/v1/auth/login', body: { email: 'gerente-feriados@teste.local', password }, ip: 'login-gerente-feriados' });
  managerToken = dataOf<{ accessToken: string }>(login.body).accessToken;
  tenantId = (await new TenantsService(database).findBySlug(environment.DEFAULT_TENANT_SLUG)).id;
}, HOOK_TIMEOUT_MILLISECONDS);
afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

const create = (body: unknown, token = ownerToken) => context.request({ method: 'POST', path: PATH, token, body });
const read = (token = ownerToken) => context.request({ method: 'GET', path: PATH, token });

describe('company holidays routes', () => {
  test('POST creates, GET lists with the optional-holiday setting, DELETE removes; each change is audited', async () => {
    const created = await create({ date: '2026-07-09', name: 'Aniversário da cidade', isRecurring: true });
    expect(created.status).toBe(201);
    const holiday = dataOf<TenantHoliday>(created.body);
    expect(holiday).toMatchObject({ date: '2026-07-09', name: 'Aniversário da cidade', isRecurring: true });

    const listed = dataOf<{ holidays: TenantHoliday[]; settings: { includeOptionalNationalHolidays: boolean } }>((await read()).body);
    expect(listed.holidays.map((item) => item.id)).toContain(holiday.id);
    expect(listed.settings.includeOptionalNationalHolidays).toBe(false);

    expect((await context.request({ method: 'DELETE', path: `${PATH}/${holiday.id}`, token: ownerToken })).status).toBe(204);
    expect(dataOf<{ holidays: TenantHoliday[] }>((await read()).body).holidays.map((item) => item.id)).not.toContain(holiday.id);
    const actions = (await database.select().from(auditEvents).where(eq(auditEvents.targetId, holiday.id))).map((event) => event.action);
    expect(actions).toEqual(expect.arrayContaining(['company.holiday_created', 'company.holiday_removed']));
  });

  test('the same date twice answers 409; an invalid date or empty name answers 400', async () => {
    expect((await create({ date: '2026-09-20', name: 'Festa' })).status).toBe(201);
    const duplicate = await create({ date: '2026-09-20', name: 'Outra' });
    expect(duplicate.status).toBe(409);
    expect((duplicate.body['error'] as { code: string }).code).toBe('TENANT_HOLIDAY_DUPLICATE');
    expect((await create({ date: '2026-02-30', name: 'Impossível' })).status).toBe(400);
    expect((await create({ date: '2026-10-01', name: '  ' })).status).toBe(400);
  });

  test('a role without company permission gets 403 on every holiday route, and no token gets 401', async () => {
    expect((await read(managerToken)).status).toBe(403);
    expect((await create({ date: '2026-11-11', name: 'Teste' }, managerToken)).status).toBe(403);
    expect((await context.request({ method: 'DELETE', path: `${PATH}/${crypto.randomUUID()}`, token: managerToken })).status).toBe(403);
    expect((await context.request({ method: 'PUT', path: `${PATH}/settings`, token: managerToken, body: { includeOptionalNationalHolidays: true } })).status).toBe(403);
    expect((await context.request({ method: 'GET', path: PATH })).status).toBe(401);
  });

  test('BOLA: another company\'s holiday id answers 404 and the row stays', async () => {
    const other = await new TenantsService(database).create(buildExtraTenantParams('outra-empresa-feriados'));
    const [foreign] = await database.insert(tenantHolidays).values({ tenantId: other.id, date: '2026-05-05', name: 'De outra empresa' }).returning();
    expect((await context.request({ method: 'DELETE', path: `${PATH}/${foreign?.id}`, token: ownerToken })).status).toBe(404);
    expect(await database.select().from(tenantHolidays).where(eq(tenantHolidays.id, foreign?.id ?? ''))).toHaveLength(1);
    expect(dataOf<{ holidays: TenantHoliday[] }>((await read()).body).holidays.map((item) => item.name)).not.toContain('De outra empresa');
    expect((await context.request({ method: 'DELETE', path: `${PATH}/nao-e-uuid`, token: ownerToken })).status).toBe(404);
  });

  test('PUT settings turns the optional national holidays on, audited with before and after', async () => {
    const saved = await context.request({ method: 'PUT', path: `${PATH}/settings`, token: ownerToken, body: { includeOptionalNationalHolidays: true } });
    expect(saved.status).toBe(200);
    expect(dataOf<{ settings: { includeOptionalNationalHolidays: boolean } }>((await read()).body).settings.includeOptionalNationalHolidays).toBe(true);
    const [event] = await database.select().from(auditEvents).where(eq(auditEvents.action, 'company.holiday_settings_changed'));
    expect(event?.metadata).toMatchObject({ before: { includeOptionalNationalHolidays: false }, after: { includeOptionalNationalHolidays: true } });
  });
});

describe('holiday calendar provider', () => {
  test('caches per tenant and year, and a change invalidates it', async () => {
    const provider = new HolidayCalendarProvider(database, new TenantsService(database));
    const service = new TenantHolidaysService(database, provider);
    const before = await provider.calendarFor({ tenantId, year: 2027 });
    expect(await provider.calendarFor({ tenantId, year: 2027 })).toBe(before);
    expect(before.isHoliday({ date: '2027-03-03' })).toBe(false);

    await service.create({ tenantId, actorId: crypto.randomUUID(), ip: 'test', date: '2027-03-03', name: 'Dia da cidade', isRecurring: false });
    const after = await provider.calendarFor({ tenantId, year: 2027 });
    expect(after).not.toBe(before);
    expect(after.holidayOn({ date: '2027-03-03' })?.name).toBe('Dia da cidade');
    expect(after.holidayOn({ date: '2027-02-08' })?.name).toContain('Carnaval');
  });
});

describe('holiday calendar provider cache', () => {
  const siteSettings = () => new TenantsService(database).getSiteSettings(tenantId);

  test('an entry expires after 60 s', async () => {
    let clock = 1_000;
    let reads = 0;
    const provider = new HolidayCalendarProvider(database, { getSiteSettings: () => { reads += 1; return siteSettings(); } }, () => clock);
    const first = await provider.calendarFor({ tenantId, year: 2031 });
    clock += 59_000;
    expect(await provider.calendarFor({ tenantId, year: 2031 })).toBe(first);
    clock += 2_000;
    expect(await provider.calendarFor({ tenantId, year: 2031 })).not.toBe(first);
    expect(reads).toBe(2);
  });

  test('a read that started before invalidate does not store its stale calendar', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let reads = 0;
    const provider = new HolidayCalendarProvider(database, { getSiteSettings: async () => { reads += 1; if (reads === 1) await gate; return siteSettings(); } });
    const inFlight = provider.calendarFor({ tenantId, year: 2032 });
    provider.invalidate(tenantId);
    release();
    await inFlight;
    await provider.calendarFor({ tenantId, year: 2032 });
    expect(reads).toBe(2);
  });

  test('a range expands the company holidays across every year of the span', async () => {
    const provider = new HolidayCalendarProvider(database, new TenantsService(database));
    await new TenantHolidaysService(database, provider).create({ tenantId, actorId: crypto.randomUUID(), ip: 'test', date: '2026-06-15', name: 'Padroeiro', isRecurring: true });
    const calendar = await provider.calendarForRange({ tenantId, from: '2029-12-28', to: '2031-01-03' });
    for (const date of ['2029-06-15', '2030-06-15', '2031-06-15']) expect(calendar.holidayOn({ date })?.name).toBe('Padroeiro');
    expect(calendar.holidayOn({ date: '2030-01-01' })).toBeDefined();
  });
});
