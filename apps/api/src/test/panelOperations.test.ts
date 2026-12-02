// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { database, type Database } from '@/infra/database/connection';
import { RealtimeHub } from '@/infra/http/realtimeHub';
import { advanceOrderItems, advanceOrders, tenants } from '@/infra/database/schema';
import { AdvanceOrdersService } from '@/modules/catalog/advanceOrders.service';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { MenuItemsService } from '@/modules/catalog/menuItems.service';
import { ContactsRepository } from '@/modules/contacts/contacts.repository';

import { createTestContext, dataOf, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

setDefaultTimeout(30_000);

// Spec 002 criteria that the old suite never exercised by name (A2.4, A5.5, A5.7), checked on the SDK-based panel routes.
let context: TestContext;
let ownerToken: string;
let tenantId = '';

type OrderBody = { id: string; status: string };

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
  const [tenant] = await database.select({ id: tenants.id }).from(tenants);
  tenantId = tenant?.id ?? '';
}, 30_000);

afterAll(async () => {
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

async function createOrder(customerName: string, phone: string): Promise<{ id: string }> {
  const dish = await new MenuItemsService(createReservadaCatalogModule(database)).create({ tenantId, input: {
    category: 'Pratos', name: `Prato ${customerName}`, description: '', priceCents: 5_000, isAvailable: true,
    weekdays: [0, 1, 2, 3, 4, 5, 6], serveFrom: null, serveUntil: null, position: 9,
  } });
  const contact = await new ContactsRepository().upsert({ executor: database, tenantId, phone, name: customerName });
  const order = await new AdvanceOrdersService(database, new RealtimeHub()).create({
    executor: database, tenantId, contactId: contact.id, conversationId: randomUUID(), customerName,
    scheduledFor: '2031-03-10', scheduledTime: '12:00', people: 2, notes: '', items: [{ menuItemId: dish.id, quantity: 1 }],
  });
  return { id: order.id };
}

describe('A2.4 advance orders in the panel', () => {
  test('the list filters by status and the team confirms, cancels or delivers, each change audited', async () => {
    const first = await createOrder('Pedro Lima', '00988880101');
    const second = await createOrder('Paula Lima', '00988880102');
    const pending = dataOf<OrderBody[]>((await context.request({ method: 'GET', path: '/v1/orders?status=pending', token: ownerToken })).body);
    expect(pending.map((order) => order.id)).toEqual(expect.arrayContaining([first.id, second.id]));

    for (const status of ['confirmed', 'delivered', 'cancelled'] as const) {
      const changed = await context.request({ method: 'POST', path: `/v1/orders/${first.id}/status`, token: ownerToken, body: { status } });
      expect(dataOf<OrderBody>(changed.body).status).toBe(status);
    }
    const stillPending = dataOf<OrderBody[]>((await context.request({ method: 'GET', path: '/v1/orders?status=pending', token: ownerToken })).body);
    expect(stillPending.map((order) => order.id)).toEqual(expect.arrayContaining([second.id]));
    expect(stillPending.map((order) => order.id)).not.toContain(first.id);
    expect((await context.request({ method: 'POST', path: `/v1/orders/${first.id}/status`, token: ownerToken, body: { status: 'paid' } })).status).toBe(400);
    expect((await context.request({ method: 'POST', path: `/v1/orders/${randomUUID()}/status`, token: ownerToken, body: { status: 'confirmed' } })).status).toBe(404);

    const audit = dataOf<{ action: string; targetId: string | null }[]>((await context.request({ method: 'GET', path: '/v1/audit', token: ownerToken })).body);
    expect(audit.filter((entry) => entry.targetId === first.id && entry.action === 'order.status_changed')).toHaveLength(3);
  });
});

describe('list filters by period (from/to, inclusive, tenant time zone)', () => {
  const listOf = async (path: string): Promise<{ status: number; body: Record<string, unknown> }> => context.request({ method: 'GET', path, token: ownerToken });

  test('orders: both ends are inclusive, an open end is allowed, bad or reversed dates answer 400', async () => {
    const order = await createOrder('Rita Prado', '00988880103');
    const idsOf = async (query: string): Promise<string[]> => dataOf<OrderBody[]>((await listOf(`/v1/orders?${query}`)).body).map((entry) => entry.id);
    expect(await idsOf('from=2031-03-10&to=2031-03-10')).toContain(order.id);
    expect(await idsOf('from=2031-03-01&to=2031-03-31')).toContain(order.id);
    expect(await idsOf('from=2031-03-10')).toContain(order.id);
    expect(await idsOf('to=2031-03-10')).toContain(order.id);
    expect(await idsOf('from=2031-03-11&to=2031-03-20')).not.toContain(order.id);
    expect(await idsOf('to=2031-03-09')).not.toContain(order.id);
    expect((await listOf('/v1/orders?from=31/03/2031')).status).toBe(400);
    expect((await listOf('/v1/orders?from=2031-02-30')).status).toBe(400);
    expect((await listOf('/v1/orders?from=2031-03-20&to=2031-03-10')).status).toBe(400);
  });

  test('reservations filter by check-in day and validate the range', async () => {
    const created = await context.request({
      method: 'POST', path: '/v1/reservations', token: ownerToken,
      body: { kind: 'event', guestName: 'Cláudia Prado', guestPhone: '00988880104', checkIn: '2032-05-15', guests: 10 },
    });
    expect(created.status).toBe(201);
    const id = dataOf<{ id: string }>(created.body).id;
    const idsOf = async (query: string): Promise<string[]> => dataOf<{ id: string }[]>((await listOf(`/v1/reservations?${query}`)).body).map((entry) => entry.id);
    expect(await idsOf('from=2032-05-15&to=2032-05-15')).toContain(id);
    expect(await idsOf('from=2032-05-16&to=2032-05-20')).not.toContain(id);
    expect(await idsOf('to=2032-05-14')).not.toContain(id);
    expect((await listOf('/v1/reservations?to=nope')).status).toBe(400);
    expect((await listOf('/v1/reservations?from=2032-06-01&to=2032-05-01')).status).toBe(400);
  });

  test('search matches name, code and phone digits as you type, ignoring mask, +55 and the ninth digit', async () => {
    const created = await context.request({
      method: 'POST', path: '/v1/reservations', token: ownerToken,
      body: { kind: 'event', guestName: 'Valéria Buscada', guestPhone: '(00) 98877-6655', checkIn: '2033-07-10', guests: 5 },
    });
    expect(created.status).toBe(201);
    const { id, code } = dataOf<{ id: string; code: string }>(created.body);
    const hits = async (term: string): Promise<boolean> => dataOf<{ id: string }[]>((await listOf(`/v1/reservations?search=${encodeURIComponent(term)}`)).body).some((entry) => entry.id === id);
    for (const term of ['Valéria', 'buscada', code.toLowerCase(), '9', '98877', '8877-66', '(00) 98877-6655', '+55 00 98877 6655', '5500988776655', '0 8877 6655']) {
      expect({ term, found: await hits(term) }).toEqual({ term, found: true });
    }
    for (const term of ['98877-6600', 'Zeferino', '+55 00 11111']) {
      expect({ term, found: await hits(term) }).toEqual({ term, found: false });
    }
    const orderCreated = await createOrder('Sérgio Buscado', '00977665544');
    const orderHits = async (term: string): Promise<boolean> => dataOf<OrderBody[]>((await listOf(`/v1/orders?search=${encodeURIComponent(term)}`)).body).some((entry) => entry.id === orderCreated.id);
    for (const term of ['sérgio', '7766', '(00) 97766-5544', '+55 00 97766 5544']) {
      expect({ term, found: await orderHits(term) }).toEqual({ term, found: true });
    }
    expect(await orderHits('Zeferino')).toBe(false);
  });

  test('multi-select filters, server-side sorting and pagination on reservations and orders', async () => {
    const listBody = async (path: string): Promise<{ data: { status: string; guestName?: string; customerName?: string }[]; pagination: { total: number; page: number; perPage: number } }> =>
      (await listOf(path)).body as never;
    const multi = await listBody('/v1/reservations?status=pending,confirmed&perPage=100');
    expect(multi.data.every((row) => ['pending', 'confirmed'].includes(row.status))).toBe(true);
    const cancelledOnly = await listBody('/v1/reservations?status=cancelled&perPage=100');
    expect(cancelledOnly.data.every((row) => row.status === 'cancelled')).toBe(true);
    const ascending = (await listBody('/v1/reservations?sortBy=guestName&sortDirection=asc&perPage=100')).data.map((row) => row.guestName ?? '');
    const descending = (await listBody('/v1/reservations?sortBy=guestName&sortDirection=desc&perPage=100')).data.map((row) => row.guestName ?? '');
    expect(ascending.length).toBeGreaterThan(1);
    expect(descending[0]?.localeCompare(descending[descending.length - 1] ?? '', 'pt-BR') ?? 0).toBeGreaterThanOrEqual(0);
    expect(ascending[0]?.localeCompare(ascending[ascending.length - 1] ?? '', 'pt-BR') ?? 0).toBeLessThanOrEqual(0);
    expect((await listOf('/v1/reservations?status=bogus')).status).toBe(400);
    expect((await listOf('/v1/reservations?sortBy=password')).status).toBe(400);
    const paged = await listBody('/v1/reservations?perPage=1&page=2');
    expect(paged.data).toHaveLength(1);
    expect(paged.pagination).toMatchObject({ page: 2, perPage: 1 });
    expect(paged.pagination.total).toBeGreaterThan(1);
    const orders = await listBody('/v1/orders?status=pending,confirmed&sortBy=customerName&sortDirection=desc&perPage=100');
    expect(orders.data.every((row) => ['pending', 'confirmed'].includes(row.status))).toBe(true);
    const names = orders.data.map((row) => row.customerName ?? '');
    expect([...names].sort((first, second) => second.localeCompare(first, 'pt-BR'))).toEqual(names);
    expect((await listOf('/v1/orders?perPage=1')).body['pagination']).toMatchObject({ perPage: 1 });
    expect((await listOf('/v1/orders?sortBy=nope')).status).toBe(400);
  });

  test('activity: day boundaries follow America/Sao_Paulo', async () => {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
    const countOf = async (query: string): Promise<number> => dataOf<unknown[]>((await listOf(`/v1/audit?${query}`)).body).length;
    expect(await countOf(`from=${today}&to=${today}`)).toBeGreaterThan(0);
    expect(await countOf('from=2001-01-01&to=2001-01-02')).toBe(0);
    expect(await countOf('search=zzzz-nobody')).toBe(0);
    expect(await countOf('sortBy=actorName&sortDirection=asc')).toBeGreaterThan(0);
    expect((await listOf('/v1/audit?sortBy=metadata')).status).toBe(400);
    expect((await listOf('/v1/audit?from=2001-01-02&to=2001-01-01')).status).toBe(400);
  });
});

// Executor whose transaction refuses to write the order items, to prove the order is not left behind.
function withFailingItems(): Database {
  return new Proxy(database, {
    get: (object, property) => {
      if (property !== 'transaction') return Reflect.get(object, property);
      return (callback: (transaction: unknown) => Promise<unknown>) => object.transaction((transaction) => callback(new Proxy(transaction, {
        get: (inner, innerProperty) => {
          if (innerProperty === 'insert') {
            return (table: unknown) => {
              if (table === advanceOrderItems) throw new Error('items write failed');
              return inner.insert(table as typeof advanceOrders);
            };
          }
          const value = Reflect.get(inner, innerProperty) as unknown;
          return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(inner) : value;
        },
      })));
    },
  });
}

describe('M1 advance order is atomic', () => {
  test('a failure writing the items rolls the order back', async () => {
    const dish = await new MenuItemsService(createReservadaCatalogModule(database)).create({ tenantId, input: {
      category: 'Pratos', name: 'Prato atômico', description: '', priceCents: 1_000, isAvailable: true,
      weekdays: [0, 1, 2, 3, 4, 5, 6], serveFrom: null, serveUntil: null, position: 9,
    } });
    const contact = await new ContactsRepository().upsert({ executor: database, tenantId, phone: '00988880199', name: 'Atômico' });
    const service = new AdvanceOrdersService(database, new RealtimeHub());
    await expect(service.create({
      executor: withFailingItems(), tenantId, contactId: contact.id, conversationId: randomUUID(), customerName: 'Atômico',
      scheduledFor: '2031-04-10', scheduledTime: '12:00', people: 1, notes: '', items: [{ menuItemId: dish.id, quantity: 1 }],
    })).rejects.toThrow('items write failed');
    expect(await database.select().from(advanceOrders).where(eq(advanceOrders.customerName, 'Atômico'))).toHaveLength(0);
  });
});

describe('A5.5 business hours', () => {
  test('the owner reads and saves the hours per weekday; a repeated day, an inverted range and a missing token are refused', async () => {
    const entries = [{ weekday: 1, opensAt: '09:00', closesAt: '17:00' }, { weekday: 6, opensAt: '10:00', closesAt: '14:00' }];
    const saved = await context.request({ method: 'PUT', path: '/v1/settings/business-hours', token: ownerToken, body: { entries } });
    expect(saved.status).toBe(200);
    const read = dataOf<{ entries: typeof entries }>((await context.request({ method: 'GET', path: '/v1/settings/business-hours', token: ownerToken })).body);
    expect(read.entries).toEqual(expect.arrayContaining(entries));
    const repeated = await context.request({ method: 'PUT', path: '/v1/settings/business-hours', token: ownerToken, body: { entries: [entries[0], entries[0]] } });
    expect(repeated.status).toBe(400);
    const inverted = await context.request({ method: 'PUT', path: '/v1/settings/business-hours', token: ownerToken, body: { entries: [{ weekday: 2, opensAt: '18:00', closesAt: '08:00' }] } });
    expect(inverted.status).toBe(400);
    expect((await context.request({ method: 'GET', path: '/v1/settings/business-hours' })).status).toBe(401);
    expect(dataOf<{ entries: unknown[] }>((await context.request({ method: 'GET', path: '/v1/settings/business-hours', token: ownerToken })).body).entries).toHaveLength(2);
  });
});

describe('A5.7 simulator only outside production', () => {
  test('with the real Meta mode on outside production, the simulator works and sends nothing to Meta (production 404 is in whatsappHybrid.test.ts)', async () => {
    const before = context.graphRequests.length;
    const inbound = await context.request({
      method: 'POST', path: '/v1/simulator/inbound', token: ownerToken,
      body: { command: { kind: 'text', from: '0559000000001', text: 'oi' } },
    });
    expect(inbound.status).toBe(200);
    expect((await context.request({ method: 'GET', path: '/v1/simulator/conversations?phone=0559000000001', token: ownerToken })).status).toBe(200);
    expect(context.graphRequests.length).toBe(before);
  });
});
