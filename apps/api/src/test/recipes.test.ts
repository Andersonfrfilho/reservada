// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { advanceOrderItems, advanceOrders, tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { MenuItemsService } from '@/modules/catalog/menuItems.service';
import { ContactsRepository } from '@/modules/contacts/contacts.repository';

import { buildValidCpf } from './cpfFixture';
import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

setDefaultTimeout(30_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const RECIPES = '/v1/recipes';
const PLANNING = '/v1/recipes-planning/planned-items';
const DAY = '2031-02-10';
const WEEKDAY_ENTRIES = [1, 2, 3, 4, 5].map((weekday) => ({ weekday, opensAt: '11:00', closesAt: '15:00' }));

let context: TestContext;
let ownerToken: string;
let tenantId = '';
let dishId = '';
let flourId = '';

function recipeBody(ingredientId: string) {
  return { yieldPortions: '4', preparationTimeMinutes: 30, instructions: 'Misture e asse.', lines: [{ ingredientId, quantity: '500', unit: 'g', notes: null }] };
}

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
  const [tenant] = await database.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, SLUG));
  tenantId = tenant?.id ?? '';
  const menu = new MenuItemsService(createReservadaCatalogModule(database));
  dishId = (await menu.create({
    tenantId, input: { category: 'Pratos', description: '', priceCents: 4_000, isAvailable: true, serveFrom: null, serveUntil: null, position: 0, name: 'Pão de queijo', weekdays: [0, 1, 2, 3, 4, 5, 6] },
  })).id;
  expect((await context.request({ method: 'PUT', path: '/v1/settings/business-hours', token: ownerToken, body: { entries: WEEKDAY_ENTRIES } })).status).toBe(200);
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

describe('recipes (recipe module)', () => {
  test('the owner keeps ingredients and the recipe of a dish; cost and margin come from the module', async () => {
    const created = await context.request({ method: 'POST', path: `${RECIPES}/ingredients`, token: ownerToken, body: { name: 'Polvilho', unit: 'kg', costPerUnit: '10' } });
    expect(created.status).toBe(201);
    flourId = dataOf<{ id: string }>(created.body).id;
    const saved = await context.request({ method: 'PUT', path: `${RECIPES}/recipes/${dishId}`, token: ownerToken, body: recipeBody(flourId) });
    expect(saved.status).toBe(200);
    const read = await context.request({ method: 'GET', path: `${RECIPES}/recipes/${dishId}?salePriceCents=4000`, token: ownerToken });
    expect(dataOf(read.body)).toMatchObject({ cost: { totalCostCents: 500, costPerPortionCents: 125, marginCents: 3_875 } });
    const costs = await context.request({ method: 'POST', path: `${RECIPES}/recipe-costs`, token: ownerToken, body: { products: [{ productId: dishId, salePriceCents: 4_000 }] } });
    expect(dataOf<{ costs: { productId: string }[] }>(costs.body).costs[0]?.productId).toBe(dishId);
  });

  test('a recipe for something that is not a product of the company is refused', async () => {
    const refused = await context.request({ method: 'PUT', path: `${RECIPES}/recipes/${crypto.randomUUID()}`, token: ownerToken, body: recipeBody(flourId) });
    expect(refused.status).toBeGreaterThanOrEqual(400);
    expect(refused.status).toBeLessThan(500);
  });

  test('only who manages the catalog reaches it: the front desk and a visitor do not', async () => {
    await context.request({ method: 'POST', path: '/v1/staff', token: ownerToken, body: { name: 'Recepção Fichas', email: 'recepcao-fichas@teste.local', password: 'recepcao-123', role: 'front_desk' } });
    const login = await context.request({ method: 'POST', path: '/v1/auth/login', body: { email: 'recepcao-fichas@teste.local', password: 'recepcao-123' }, ip: 'recipes-front-desk' });
    const token = dataOf<{ accessToken: string }>(login.body).accessToken;
    expect([401, 403]).toContain((await context.request({ method: 'GET', path: `${RECIPES}/ingredients`, token })).status);
    expect([401, 403]).toContain((await context.request({ method: 'GET', path: `${RECIPES}/ingredients` })).status);
    expect([401, 403]).toContain((await context.request({ method: 'GET', path: `${PLANNING}?source=orders&from=${DAY}&to=${DAY}`, token })).status);
  });

  test('the ingredient in a recipe cannot be deleted', async () => {
    const refused = await context.request({ method: 'DELETE', path: `${RECIPES}/ingredients/${flourId}`, token: ownerToken });
    expect(refused.status).toBe(409);
  });
});

describe('planned dishes for the shopping list', () => {
  async function insertOrder(params: { readonly quantity: number; readonly status?: string }): Promise<void> {
    const contact = await new ContactsRepository().upsert({ executor: database, tenantId, phone: '00988880001', name: 'Cliente Fictício' });
    const [order] = await database.insert(advanceOrders).values({
      tenantId, code: `PED-${Math.random().toString(36).slice(2, 8).toUpperCase()}`, contactId: contact.id, customerName: 'Cliente Fictício', scheduledFor: DAY, scheduledTime: '12:00',
      people: 2, totalCents: 4_000 * params.quantity, channel: 'whatsapp', status: params.status ?? 'confirmed',
    }).returning();
    await database.insert(advanceOrderItems).values({ orderId: order?.id ?? '', menuItemId: dishId, name: 'Pão de queijo', unitPriceCents: 4_000, quantity: params.quantity });
  }

  const planned = async (source: string, from = DAY, to = DAY) => dataOf<{ productId: string; quantity: string }[]>((await context.request({ method: 'GET', path: `${PLANNING}?source=${source}&from=${from}&to=${to}`, token: ownerToken })).body);

  test('advance orders are summed per dish inside the period, without the cancelled ones', async () => {
    await insertOrder({ quantity: 3 });
    await insertOrder({ quantity: 2, status: 'pending' });
    await insertOrder({ quantity: 9, status: 'cancelled' });
    expect(await planned('orders')).toEqual([{ productId: dishId, quantity: '5.0000' }]);
    expect(await planned('orders', '2031-02-11', '2031-02-12')).toEqual([]);
    expect(await planned('tables')).toEqual([]);
  });

  test('a table booking with dishes is the other source, and the shopping list turns both into ingredients', async () => {
    const booked = await context.request({
      method: 'POST', path: `/v1/public/${SLUG}/table-bookings`, ip: 'recipes-table',
      body: { guestName: 'Hóspede Fictício', guestPhone: '(00) 97777-4001', guestCpf: buildValidCpf(7400), date: DAY, time: '12:30', people: 2, notes: '', acceptsPrivacy: true, items: [{ menuItemId: dishId, quantity: 4 }] },
    });
    expect(booked.status).toBe(201);
    expect(await planned('tables')).toEqual([{ productId: dishId, quantity: '4.0000' }]);
    expect(await planned('orders')).toEqual([{ productId: dishId, quantity: '5.0000' }]);
    const list = await context.request({ method: 'POST', path: `${RECIPES}/shopping-lists`, token: ownerToken, body: { items: await planned('tables') } });
    expect(list.status).toBe(200);
    expect(dataOf(list.body)).toMatchObject({ rows: [{ name: 'Polvilho', unit: 'kg' }], productsWithoutRecipe: [] });
  });

  test('refuses a reversed or too long period', async () => {
    expect((await context.request({ method: 'GET', path: `${PLANNING}?source=orders&from=2031-02-12&to=2031-02-10`, token: ownerToken })).status).toBe(400);
    expect((await context.request({ method: 'GET', path: `${PLANNING}?source=orders&from=2031-01-01&to=2031-12-31`, token: ownerToken })).status).toBe(400);
    expect((await context.request({ method: 'GET', path: `${PLANNING}?source=other&from=${DAY}&to=${DAY}`, token: ownerToken })).status).toBe(400);
  });
});
