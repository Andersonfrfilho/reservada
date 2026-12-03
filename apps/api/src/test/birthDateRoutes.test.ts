// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { auditEvents, reservationCompanions, reservations, tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { MenuItemsService } from '@/modules/catalog/menuItems.service';
import { assertEligibleToOrder } from '@/modules/reservations/orderEligibility.guard';
import { DEFAULT_ZODIAC_SUGGESTIONS } from '@/shared/booking/zodiac';

import { buildValidCpf } from './cpfFixture';
import { createTestContext, dataOf, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

setDefaultTimeout(30_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const MONDAY = '2031-02-10';
const BIRTH_DATE = '1990-03-14';
const COMPANION_BIRTH_DATE = '1987-07-23';

let context: TestContext;
let ownerToken: string;
let tenantId = '';
let counter = 0;
let wineId = '';
let guestsOnlyId = '';
let plainDishId = '';

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
  const [tenant] = await database.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, SLUG));
  tenantId = tenant?.id ?? '';
  const menu = new MenuItemsService(createReservadaCatalogModule(database));
  const base = { category: 'Bebidas', description: '', priceCents: 3_000, isAvailable: true, serveFrom: null, serveUntil: null, position: 0, weekdays: [0, 1, 2, 3, 4, 5, 6] };
  wineId = (await menu.create({ tenantId, input: { ...base, name: 'Vinho Teste', minimumAge: 18 } })).id;
  guestsOnlyId = (await menu.create({ tenantId, input: { ...base, name: 'Café dos hóspedes', audience: 'staying_guests' } })).id;
  plainDishId = (await menu.create({ tenantId, input: { ...base, name: 'Suco Teste' } })).id;
  const hours = await context.request({ method: 'PUT', path: '/v1/settings/business-hours', token: ownerToken, body: { entries: [1, 2, 3, 4, 5].map((weekday) => ({ weekday, opensAt: '11:00', closesAt: '15:00' })) } });
  expect(hours.status).toBe(200);
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

function bookTable(extra: Record<string, unknown>) {
  counter += 1;
  return context.request({
    method: 'POST', path: `/v1/public/${SLUG}/table-bookings`, ip: `birth-date-${counter}`,
    body: {
      guestName: 'Hóspede Fictício', guestPhone: `(00) 96666-${String(1000 + counter)}`, guestCpf: buildValidCpf(8000 + counter),
      date: MONDAY, time: '12:30', people: 2, notes: '', acceptsPrivacy: true, ...extra,
    },
  });
}

describe('birth date on a reservation (panel)', () => {
  test('stores the booker and companion birth dates and returns them on the detail only', async () => {
    const created = await context.request({ method: 'POST', path: '/v1/reservations', token: ownerToken, body: {
      kind: 'lodging', packageId: null, guestName: 'Ana Souza', guestPhone: '00999994444', guestEmail: null, checkIn: '2031-03-12', checkOut: '2031-03-16', guests: 2, notes: '',
      bookerBirthDate: BIRTH_DATE, companions: [{ name: 'Beto Souza', ageGroup: 'adult', slot: 0, birthDate: COMPANION_BIRTH_DATE }],
    } });
    expect(created.status).toBe(201);
    const view = dataOf<Record<string, unknown> & { id: string }>(created.body);
    expect(JSON.stringify(view)).not.toContain(BIRTH_DATE);
    const detail = dataOf<{ welcome: { bookerBirthDate: string | null }; companions: { birthDate: string | null }[] }>((await context.request({ method: 'GET', path: `/v1/reservations/${view.id}`, token: ownerToken })).body);
    expect(detail.welcome.bookerBirthDate).toBe(BIRTH_DATE);
    expect(detail.companions[0]?.birthDate).toBe(COMPANION_BIRTH_DATE);
    const list = dataOf<Record<string, unknown>[]>((await context.request({ method: 'GET', path: '/v1/reservations', token: ownerToken })).body);
    expect(JSON.stringify(list)).not.toContain(BIRTH_DATE);
    const [row] = await database.select({ birthDate: reservations.bookerBirthDate }).from(reservations).where(eq(reservations.id, view.id));
    expect(row?.birthDate).toBe(BIRTH_DATE);
    const [companion] = await database.select({ birthDate: reservationCompanions.birthDate }).from(reservationCompanions).where(eq(reservationCompanions.reservationId, view.id));
    expect(companion?.birthDate).toBe(COMPANION_BIRTH_DATE);
  });

  test('PATCH keeps it when absent, clears with null, and refuses future or impossible dates', async () => {
    const created = await context.request({ method: 'POST', path: '/v1/reservations', token: ownerToken, body: {
      kind: 'lodging', packageId: null, guestName: 'Caio Lima', guestPhone: '00999993333', guestEmail: null, checkIn: '2031-04-01', checkOut: '2031-04-03', guests: 1, notes: '', bookerBirthDate: BIRTH_DATE,
    } });
    const { id } = dataOf<{ id: string }>(created.body);
    await context.request({ method: 'PATCH', path: `/v1/reservations/${id}`, token: ownerToken, body: { notes: 'x' } });
    const kept = dataOf<{ welcome: { bookerBirthDate: string | null } }>((await context.request({ method: 'GET', path: `/v1/reservations/${id}`, token: ownerToken })).body);
    expect(kept.welcome.bookerBirthDate).toBe(BIRTH_DATE);
    expect((await context.request({ method: 'PATCH', path: `/v1/reservations/${id}`, token: ownerToken, body: { bookerBirthDate: '2999-01-01' } })).status).toBe(400);
    expect((await context.request({ method: 'PATCH', path: `/v1/reservations/${id}`, token: ownerToken, body: { bookerBirthDate: '1990-02-30' } })).status).toBe(400);
    expect((await context.request({ method: 'PATCH', path: `/v1/reservations/${id}`, token: ownerToken, body: { bookerBirthDate: '14/03/1990' } })).status).toBe(400);
    expect((await context.request({ method: 'PATCH', path: `/v1/reservations/${id}`, token: ownerToken, body: { bookerBirthDate: null } })).status).toBe(200);
    const cleared = dataOf<{ welcome: { bookerBirthDate: string | null } }>((await context.request({ method: 'GET', path: `/v1/reservations/${id}`, token: ownerToken })).body);
    expect(cleared.welcome.bookerBirthDate).toBeNull();
  });

  test('privacy: not in the export, not in the audit trail', async () => {
    const csv = await context.application.router.handle(new Request('http://localhost/v1/exports/reservations?format=csv&scope=all', { headers: { authorization: `Bearer ${ownerToken}` } }), '127.0.0.1');
    const text = await csv!.text();
    expect(text.length).toBeGreaterThan(50);
    for (const needle of [BIRTH_DATE, '14/03/1990', COMPANION_BIRTH_DATE, '23/07/1987']) expect(text).not.toContain(needle);
    const events = await database.select({ metadata: auditEvents.metadata }).from(auditEvents);
    expect(JSON.stringify(events)).not.toContain(BIRTH_DATE);
    expect(JSON.stringify(events)).not.toContain(COMPANION_BIRTH_DATE);
  });
});

describe('suggestions per sign (staff only)', () => {
  test('defaults, an edit and a reset; the guest-facing detail never carries them', async () => {
    const initial = dataOf<{ suggestions: Record<string, string> }>((await context.request({ method: 'GET', path: '/v1/birthday-suggestions', token: ownerToken })).body);
    expect(initial.suggestions['pisces']).toBe(DEFAULT_ZODIAC_SUGGESTIONS.pisces);
    const saved = await context.request({ method: 'PUT', path: '/v1/birthday-suggestions', token: ownerToken, body: { suggestions: { pisces: 'Uma taça de espumante', leo: '' } } });
    expect(saved.status).toBe(200);
    expect(dataOf<{ suggestions: Record<string, string> }>(saved.body).suggestions).toMatchObject({ pisces: 'Uma taça de espumante', leo: DEFAULT_ZODIAC_SUGGESTIONS.leo });
    expect((await context.request({ method: 'PUT', path: '/v1/birthday-suggestions', token: ownerToken, body: { suggestions: { pisces: 'x'.repeat(201) } } })).status).toBe(400);
    const reset = await context.request({ method: 'PUT', path: '/v1/birthday-suggestions', token: ownerToken, body: { suggestions: {} } });
    expect(dataOf<{ suggestions: Record<string, string> }>(reset.body).suggestions['pisces']).toBe(DEFAULT_ZODIAC_SUGGESTIONS.pisces);
  });

  test('needs a session', async () => {
    expect((await context.request({ method: 'GET', path: '/v1/birthday-suggestions' })).status).toBe(401);
  });
});

describe('who may order (table booking dishes)', () => {
  test('a minimum-age dish needs the birth date, refuses under age and accepts on the 18th birthday', async () => {
    const items = [{ menuItemId: wineId, quantity: 1 }];
    const missing = await bookTable({ items });
    expect(missing.status).toBe(400);
    expect(JSON.stringify(missing.body)).toContain('BIRTH_DATE_REQUIRED');
    const tooYoung = await bookTable({ items, bookerBirthDate: '2013-02-11' });
    expect(tooYoung.status).toBe(400);
    expect(JSON.stringify(tooYoung.body)).toContain('MINIMUM_AGE_NOT_MET');
    expect(JSON.stringify(tooYoung.body)).toContain('maiores de 18');
    const exactly = await bookTable({ items, bookerBirthDate: '2013-02-10' });
    expect(exactly.status).toBe(201);
  });

  test('a dish without rule never asks for the birth date', async () => {
    expect((await bookTable({ items: [{ menuItemId: plainDishId, quantity: 1 }] })).status).toBe(201);
  });

  test('staying-guests-only dishes are refused to someone without a stay', async () => {
    const refused = await bookTable({ items: [{ menuItemId: guestsOnlyId, quantity: 1 }] });
    expect(refused.status).toBe(400);
    expect(JSON.stringify(refused.body)).toContain('STAYING_GUESTS_ONLY');
  });

  test('a stay approved and waiting for the money counts as a staying guest, a pending one does not', async () => {
    counter += 1;
    const guest = { guestName: 'Hóspede Fictício', guestPhone: `(00) 95555-${String(2000 + counter)}`, guestEmail: '', kind: 'lodging' as const, packageId: null, checkIn: MONDAY, checkOut: '2031-02-12', guests: 2, notes: '' };
    const created = await context.application.services.reservationsService.create({ tenantId, channel: 'panel', input: guest });
    const eligibilities = [{ minimumAge: undefined, audience: 'staying_guests' as const }];
    const check = () => assertEligibleToOrder({ executor: database, tenantId, reservationId: created.id, onDate: MONDAY, eligibilities });
    await expect(check()).rejects.toThrow();
    await database.update(reservations).set({ status: 'payment_confirming' }).where(eq(reservations.id, created.id));
    await expect(check()).resolves.toBeUndefined();
  });

  test('the public menu shows the rule; the staff order line carries the +18 pill data and the age', async () => {
    const menu = dataOf<{ menu: { sections: { items: { id: string; minimumAge: number | null; audience: string }[] }[] } }>((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/showcase` })).body);
    const wine = menu.menu.sections.flatMap((section) => section.items).find((item) => item.id === wineId);
    expect(wine).toMatchObject({ minimumAge: 18, audience: 'everyone' });
    const orders = dataOf<{ items: { name: string; minimumAge: number | null }[]; customerAge: number | null }[]>((await context.request({ method: 'GET', path: '/v1/orders?perPage=100', token: ownerToken })).body);
    const withWine = orders.find((order) => order.items.some((item) => item.name === 'Vinho Teste'));
    expect(withWine?.items.find((item) => item.name === 'Vinho Teste')?.minimumAge).toBe(18);
    expect(withWine?.customerAge).toBe(18);
  });
});
