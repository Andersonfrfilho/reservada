// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { parsePackageDetails } from '@/modules/catalog/packageDetails.schema';
import { PackagesService } from '@/modules/catalog/packages.service';
import type { StayCalendar } from '@/shared/booking/stayRules.types';

import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

setDefaultTimeout(30_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const NOW = new Date('2040-12-20T13:00:00Z');
// 2041-01-02 is a Wednesday; 2041-01-06 a Sunday.
const WEDNESDAY_IN = '2041-01-02';
const THURSDAY_IN = '2041-01-03';
const SUNDAY_IN = '2041-01-06';
const WEDNESDAY_OUT = '2041-03-06';
const NOTICE = 'Excepcionalmente nesta temporada você pode chegar na quarta, quinta ou sexta e ficar até domingo.';

let context: TestContext;
let ownerToken = '';
let chaletId = '';
let phoneCounter = 0;

function reserve(params: { readonly checkIn: string; readonly checkOut: string | null }) {
  phoneCounter += 1;
  return context.request({
    method: 'POST', path: '/v1/reservations', token: ownerToken,
    body: {
      kind: 'lodging', packageId: chaletId, guestName: 'Rita Alves', guestEmail: null, guestPhone: `0097755${String(phoneCounter).padStart(4, '0')}`,
      checkIn: params.checkIn, checkOut: params.checkOut, guests: 2, adults: 2, children: 0, childrenAges: [], notes: '', priceOptionKey: 'casal',
    },
  });
}

const season = {
  name: 'Temporada de teste', startsOn: '2041-01-01', endsOn: '2041-02-28', startWeekdays: [3, 4, 5], endWeekday: 0, minNights: 2, notice: NOTICE,
};

beforeAll(async () => {
  context = await createTestContext({ now: () => NOW });
  ownerToken = await context.loginAsOwner();
  const [tenant] = await database.select({ id: tenants.id }).from(tenants);
  chaletId = (await new PackagesService(createReservadaCatalogModule(database)).create({ tenantId: tenant?.id ?? '', input: {
    category: 'lodging', name: 'Chalé da temporada', priceCents: 210_000, priceNote: '', includes: '', capacity: 'até 4 pessoas', notes: '', position: 97, isPaused: false,
    details: parsePackageDetails({
      booking: { startWeekdays: [5], nights: 2, checkInTime: '10:00', checkOutTime: '18:00', maxGuests: 4 },
      pricing: { mode: 'profile', profiles: [{ key: 'casal', label: 'Casal', priceCents: 210_000 }] },
    }),
  } })).id;
}, 60_000);
afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

describe('calendar and seasons routes', () => {
  test('a season with both an end weekday and a fixed length is refused; a valid one is saved and listed', async () => {
    const invalid = await context.request({ method: 'POST', path: '/v1/stay-rules/seasons', token: ownerToken, body: { ...season, nights: 3, packageIds: [chaletId] } });
    expect(invalid.status).toBe(400);
    const created = await context.request({ method: 'POST', path: '/v1/stay-rules/seasons', token: ownerToken, body: { ...season, packageIds: [chaletId] } });
    expect(created.status).toBe(201);
    expect(dataOf<StayCalendar>(created.body).seasons.map((item) => item.name)).toContain(season.name);
    expect((await context.request({ method: 'GET', path: '/v1/stay-rules' })).status).toBe(401);
  });

  test('a Wednesday arrival in the season is accepted, ends on Sunday and the estimate is pro rata; outside it is refused', async () => {
    const inSeason = await reserve({ checkIn: WEDNESDAY_IN, checkOut: '2041-01-04' });
    expect(inSeason.status).toBe(201);
    expect(dataOf<{ checkOut: string; estimatedPriceCents: number }>(inSeason.body)).toMatchObject({ checkOut: SUNDAY_IN, estimatedPriceCents: 420_000 });
    const outside = await reserve({ checkIn: WEDNESDAY_OUT, checkOut: null });
    expect(outside.status).toBe(400);
    expect(JSON.stringify(outside.body)).toContain('sexta');
  });

  test('the year holidays come from the company calendar (national names as the robot says them), staff only', async () => {
    const response = await context.request({ method: 'GET', path: '/v1/stay-rules/holidays?year=2041', token: ownerToken });
    expect(response.status).toBe(200);
    const holidays = dataOf<{ date: string; name: string }[]>(response.body);
    expect(holidays).toContainEqual({ date: '2041-12-25', name: 'Natal' });
    expect(holidays.map((holiday) => holiday.date)).toEqual([...holidays.map((holiday) => holiday.date)].sort());
    expect((await context.request({ method: 'GET', path: '/v1/stay-rules/holidays?year=2041' })).status).toBe(401);
    expect((await context.request({ method: 'GET', path: '/v1/stay-rules/holidays?year=abc', token: ownerToken })).status).toBe(400);
  });

  test('"Testar uma data" answers what the site and the bot offer', async () => {
    const tested = await context.request({ method: 'GET', path: `/v1/stay-rules/test?packageId=${chaletId}&date=${WEDNESDAY_IN}`, token: ownerToken });
    expect(tested.status).toBe(200);
    const result = dataOf<{ isArrivalAllowed: boolean; checkOut: string; nights: number; seasonName: string; botAnswer: string }>(tested.body);
    expect(result).toMatchObject({ isArrivalAllowed: true, checkOut: SUNDAY_IN, nights: 4, seasonName: season.name });
    expect(result.botAnswer).toContain(NOTICE);
    const saturday = dataOf<{ isArrivalAllowed: boolean; refusal: string }>((await context.request({ method: 'GET', path: `/v1/stay-rules/test?packageId=${chaletId}&date=2041-01-05`, token: ownerToken })).body);
    expect(saturday.isArrivalAllowed).toBe(false);
    expect(saturday.refusal).toContain('quarta a sexta');
  });

  test('a closed date that contradicts a confirmed stay is reported before saving, then refuses any stay crossing it', async () => {
    const confirmed = await reserve({ checkIn: '2041-01-11', checkOut: null });
    const id = dataOf<{ id: string; code: string }>(confirmed.body);
    expect((await context.request({ method: 'POST', path: `/v1/reservations/${id.id}/status`, token: ownerToken, body: { status: 'confirmed', note: '' } })).status).toBe(200);
    const closure = { label: 'Manutenção da piscina', startsOn: '2041-01-12', endsOn: '2041-01-12', mode: 'closed' };
    const conflicts = await context.request({ method: 'POST', path: '/v1/stay-rules/blocked-dates/conflicts', token: ownerToken, body: { rule: closure } });
    expect(conflicts.status).toBe(200);
    expect(dataOf<{ code: string; reason: string }[]>(conflicts.body)).toEqual([expect.objectContaining({ code: id.code, reason: 'Manutenção da piscina: fechado em 12/01' })]);
    expect((await context.request({ method: 'POST', path: '/v1/stay-rules/blocked-dates', token: ownerToken, body: closure })).status).toBe(201);
    const crossing = await reserve({ checkIn: '2041-01-09', checkOut: null });
    expect(crossing.status).toBe(400);
    expect(JSON.stringify(crossing.body)).toContain('fechado em 12/01');
  });

  test('a staff day off blocks the arrival until removed; every change is in the history with before and after', async () => {
    const saved = await context.request({ method: 'POST', path: '/v1/stay-rules/days-off', token: ownerToken, body: { label: 'Folga de quinta', weekdays: [4], blocks: 'arrival' } });
    expect(saved.status).toBe(201);
    expect((await reserve({ checkIn: THURSDAY_IN, checkOut: null })).status).toBe(400);
    const dayOffId = dataOf<StayCalendar>(saved.body).daysOff[0]?.id ?? '';
    expect((await context.request({ method: 'DELETE', path: `/v1/stay-rules/days-off/${dayOffId}`, token: ownerToken })).status).toBe(200);
    expect((await reserve({ checkIn: THURSDAY_IN, checkOut: null })).status).toBe(201);
    const history = dataOf<{ metadata: { change: string; kind: string; before: unknown; after: unknown } }[]>((await context.request({ method: 'GET', path: '/v1/stay-rules/history', token: ownerToken })).body);
    expect(history[0]?.metadata).toMatchObject({ change: 'removed', kind: 'days-off', before: expect.objectContaining({ label: 'Folga de quinta' }), after: null });
    expect(history.some((entry) => entry.metadata.change === 'created' && entry.metadata.kind === 'seasons')).toBe(true);
  });

  test('the public calendar is open, cached and lists the season', async () => {
    const response = await context.request({ method: 'GET', path: `/v1/public/${SLUG}/stay-calendar` });
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toContain('max-age');
    expect(dataOf<StayCalendar>(response.body).seasons.map((item) => item.name)).toContain(season.name);
  });
});
