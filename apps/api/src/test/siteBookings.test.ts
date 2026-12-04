// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { reservations, tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { MenuItemsService } from '@/modules/catalog/menuItems.service';
import { setLogSink } from '@/shared/logging/logger';

import { buildValidCpf } from './cpfFixture';
import { createTestContext, dataOf, openGuestSession, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

setDefaultTimeout(30_000);

type OrderBody = {
  id: string; code: string; channel: string; reservationCode: string | null; totalCents: number;
  items: { name: string; quantity: number; note: string }[];
};
type ReservationBody = { id: string; code: string; kind: string; reservedTime: string | null; channel: string; status: string };

const SLUG = environment.DEFAULT_TENANT_SLUG;
const MONDAY = '2031-02-10';
const SUNDAY = '2031-02-09';
const WEEKDAY_ENTRIES = [1, 2, 3, 4, 5].map((weekday) => ({ weekday, opensAt: '11:00', closesAt: '15:00' }));

let context: TestContext;
let ownerToken: string;
let tenantId = '';
let counter = 0;
let lunchDish = '';
let sundayDish = '';

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
  const [tenant] = await database.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, SLUG));
  tenantId = tenant?.id ?? '';
  const menu = new MenuItemsService(createReservadaCatalogModule(database));
  const base = { category: 'Pratos', description: '', priceCents: 4_500, isAvailable: true, serveFrom: null, serveUntil: null, position: 0 };
  lunchDish = (await menu.create({ tenantId, input: { ...base, name: 'Feijoada', weekdays: [1, 2, 3, 4, 5, 6, 0], serveFrom: '11:00', serveUntil: '13:00' } })).id;
  sundayDish = (await menu.create({ tenantId, input: { ...base, name: 'Galinhada', weekdays: [0] } })).id;
  const hours = await context.request({ method: 'PUT', path: '/v1/settings/business-hours', token: ownerToken, body: { entries: WEEKDAY_ENTRIES } });
  expect(hours.status).toBe(200);
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
});

function nextGuest(): { guestName: string; guestPhone: string; guestCpf: string; ip: string } {
  counter += 1;
  return { guestName: 'Hóspede Fictício', guestPhone: `(00) 97777-${String(1000 + counter)}`, guestCpf: buildValidCpf(7000 + counter), ip: `site-booking-${counter}` };
}

function bookTable(extra: Record<string, unknown> = {}, guest = nextGuest()) {
  const { ip, ...identity } = guest;
  return context.request({
    method: 'POST', path: `/v1/public/${SLUG}/table-bookings`, ip,
    body: { ...identity, date: MONDAY, time: '12:30', people: 4, notes: 'Perto da janela', acceptsPrivacy: true, ...extra },
  });
}

describe('table booking from the site', () => {
  test('creates a pending restaurant reservation that the panel lists, filters by kind and confirms', async () => {
    const created = await bookTable();
    expect(created.status).toBe(201);
    const { code, orderCode } = dataOf<{ code: string; orderCode: string | null }>(created.body);
    expect(orderCode).toBeNull();
    const all = dataOf<ReservationBody[]>((await context.request({ method: 'GET', path: '/v1/reservations?kind=restaurant', token: ownerToken })).body);
    const mine = all.find((item) => item.code === code);
    expect(mine).toMatchObject({ kind: 'restaurant', reservedTime: '12:30', channel: 'site', status: 'pending' });
    expect(all.every((item) => item.kind === 'restaurant')).toBe(true);
    const lodging = dataOf<ReservationBody[]>((await context.request({ method: 'GET', path: '/v1/reservations?kind=lodging', token: ownerToken })).body);
    expect(lodging.some((item) => item.code === code)).toBe(false);
    const confirmed = await context.request({ method: 'POST', path: `/v1/reservations/${mine?.id}/status`, token: ownerToken, body: { status: 'confirmed' } });
    expect(confirmed.status).toBe(200);
  });

  test('keeps the optional e-mail on the reservation and refuses an invalid one', async () => {
    const created = await bookTable({ guestEmail: 'convidado@exemplo.test' });
    expect(created.status).toBe(201);
    const { code } = dataOf<{ code: string }>(created.body);
    const [row] = await database.select({ guestEmail: reservations.guestEmail }).from(reservations).where(eq(reservations.code, code));
    expect(row?.guestEmail).toBe('convidado@exemplo.test');
    expect((await bookTable({ guestEmail: 'sem-arroba' })).status).toBe(400);
    expect((await bookTable({ guestEmail: '' })).status).toBe(201);
  });

  test('refuses a closed weekday, a time outside the hours, a past date and an invalid CPF', async () => {
    expect((await bookTable({ date: SUNDAY })).status).toBe(400);
    expect((await bookTable({ time: '16:00' })).status).toBe(400);
    expect((await bookTable({ time: '10:30' })).status).toBe(400);
    expect((await bookTable({ date: '2020-01-06' })).status).toBe(400);
    expect((await bookTable({ guestCpf: '11111111111' })).status).toBe(400);
    expect((await bookTable({ acceptsPrivacy: false })).status).toBe(400);
  });

  test('with dishes it also creates a site order linked to the reservation, paid at the establishment', async () => {
    const created = await bookTable({ time: '12:00', items: [{ menuItemId: lunchDish, quantity: 2, note: 'sem pimenta' }] });
    expect(created.status).toBe(201);
    const { code, orderCode } = dataOf<{ code: string; orderCode: string }>(created.body);
    const orders = dataOf<OrderBody[]>((await context.request({ method: 'GET', path: '/v1/orders?channel=site', token: ownerToken })).body);
    const order = orders.find((item) => item.code === orderCode);
    expect(order).toMatchObject({ channel: 'site', reservationCode: code, totalCents: 9_000 });
    expect(order?.items[0]).toMatchObject({ name: 'Feijoada', quantity: 2, note: 'sem pimenta' });
    const whatsapp = dataOf<OrderBody[]>((await context.request({ method: 'GET', path: '/v1/orders?channel=whatsapp', token: ownerToken })).body);
    expect(whatsapp.some((item) => item.code === orderCode)).toBe(false);
  });

  test('refuses a dish that is not served at that day or hour, and creates nothing', async () => {
    const before = dataOf<ReservationBody[]>((await context.request({ method: 'GET', path: '/v1/reservations?kind=restaurant', token: ownerToken })).body).length;
    expect((await bookTable({ items: [{ menuItemId: sundayDish, quantity: 1 }] })).status).toBe(400);
    expect((await bookTable({ time: '14:00', items: [{ menuItemId: lunchDish, quantity: 1 }] })).status).toBe(400);
    const after = dataOf<ReservationBody[]>((await context.request({ method: 'GET', path: '/v1/reservations?kind=restaurant', token: ownerToken })).body).length;
    expect(after).toBe(before);
  });

  test('keeps the phone and CPF out of the logs', async () => {
    const lines: string[] = [];
    setLogSink((line: string) => lines.push(line));
    const guest = nextGuest();
    expect((await bookTable({}, guest)).status).toBe(201);
    setLogSink(undefined);
    const logged = lines.join('\n');
    expect(logged).not.toContain(guest.guestCpf);
    expect(logged).not.toContain(guest.guestPhone.replace(/\D/g, ''));
  });
});

describe('advance order from the guest area', () => {
  async function signedInStay(): Promise<{ cookie: string; stayCode: string }> {
    const guest = nextGuest();
    const { ip, ...identity } = guest;
    const stay = await context.request({
      method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip,
      body: { ...identity, kind: 'lodging', checkIn: MONDAY, checkOut: '2031-02-12', guests: 2, notes: '', acceptsPrivacy: true },
    });
    expect(stay.status).toBe(201);
    const cookie = await openGuestSession({ context, slug: SLUG, phone: identity.guestPhone, cpf: identity.guestCpf, ip });
    return { cookie, stayCode: dataOf<{ code: string }>(stay.body).code };
  }

  const orderBody = (stayCode: string, extra: Record<string, unknown> = {}) => ({
    reservationCode: stayCode, date: '2031-02-11', time: '12:00', people: 2, notes: '', items: [{ menuItemId: lunchDish, quantity: 1, note: '' }], ...extra,
  });

  test('a signed-in guest orders for a day of the stay and the order hangs from the stay', async () => {
    const { cookie, stayCode } = await signedInStay();
    const response = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests/me/orders`, headers: { cookie }, ip: 'stay-order-1', body: orderBody(stayCode) });
    expect(response.status).toBe(201);
    const { orderCode } = dataOf<{ orderCode: string }>(response.body);
    const orders = dataOf<OrderBody[]>((await context.request({ method: 'GET', path: '/v1/orders?channel=site', token: ownerToken })).body);
    expect(orders.find((item) => item.code === orderCode)).toMatchObject({ channel: 'site', reservationCode: stayCode });
  });

  test('the guest area lists the guest\'s own orders with the items and the status; another guest sees none of them', async () => {
    const { cookie, stayCode } = await signedInStay();
    const other = await signedInStay();
    const created = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests/me/orders`, headers: { cookie }, ip: 'stay-order-list', body: orderBody(stayCode, { notes: 'sem cebola' }) });
    const { orderCode } = dataOf<{ orderCode: string }>(created.body);
    const listed = dataOf<{ code: string; reservationCode: string; status: string; items: { name: string; quantity: number }[] }[]>((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/guests/me/orders`, headers: { cookie } })).body);
    expect(listed.find((order) => order.code === orderCode)).toMatchObject({ reservationCode: stayCode, status: 'pending', items: [{ name: 'Feijoada', quantity: 1 }] });
    expect(JSON.stringify(listed)).not.toContain('contactPhone');
    const others = dataOf<{ code: string }[]>((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/guests/me/orders`, headers: { cookie: other.cookie } })).body);
    expect(others.map((order) => order.code)).not.toContain(orderCode);
    expect((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/guests/me/orders` })).status).toBe(401);
  });

  test('refuses a day outside the stay, someone else\'s stay, no dishes and a signed-out caller', async () => {
    const { cookie, stayCode } = await signedInStay();
    const other = await signedInStay();
    const send = (body: unknown, headers: Record<string, string>) => context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests/me/orders`, headers, ip: 'stay-order-2', body });
    expect((await send(orderBody(stayCode, { date: '2031-02-20' }), { cookie })).status).toBe(400);
    expect((await send(orderBody(other.stayCode), { cookie })).status).toBe(404);
    expect((await send(orderBody(stayCode, { items: [] }), { cookie })).status).toBe(400);
    expect((await send(orderBody(stayCode), {})).status).toBe(401);
  });
});

describe('public menu by day and hour', () => {
  test('lists only the dishes served then', async () => {
    const names = async (query: string): Promise<string[]> => dataOf<{ sections: { items: { name: string }[] }[] }>(
      (await context.request({ method: 'GET', path: `/v1/public/${SLUG}/menu?${query}` })).body,
    ).sections.flatMap((section) => section.items.map((item) => item.name));
    const mondayNoon = await names(`date=${MONDAY}&time=12:00`);
    expect(mondayNoon).toContain('Feijoada');
    expect(mondayNoon).not.toContain('Galinhada');
    const sundayAfternoon = await names(`date=${SUNDAY}&time=14:00`);
    expect(sundayAfternoon).toContain('Galinhada');
    expect(sundayAfternoon).not.toContain('Feijoada');
  });
});
