// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, expect, test } from 'bun:test';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { MenuItemsService } from '@/modules/catalog/menuItems.service';

import { buildValidCpf } from './cpfFixture';
import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

const DAY = '2031-02-10';
const SLUG = environment.DEFAULT_TENANT_SLUG;
const PLANNED = `/v1/recipes-planning/planned-items?source=tables&from=${DAY}&to=${DAY}`;
let context: TestContext;
let token: string;

beforeAll(async () => {
  context = await createTestContext();
  token = await context.loginAsOwner();
  const entries = [1, 2, 3, 4, 5].map((weekday) => ({ weekday, opensAt: '11:00', closesAt: '15:00' }));
  expect((await request('PUT', '/v1/settings/business-hours', { entries })).status).toBe(200);
}, HOOK_TIMEOUT_MILLISECONDS);
afterAll(async () => { await context?.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

function request(method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown) {
  return context.request({ method, path, token, ...(body !== undefined ? { body } : {}) });
}

async function createId(path: string, body: unknown): Promise<string> {
  const response = await request('POST', path, body);
  expect(response.status).toBe(201);
  return dataOf<{ id: string }>(response.body).id;
}

async function recipe(productId: string, ingredientId: string, quantity: string, yieldPortions: string): Promise<void> {
  const body = { yieldPortions, preparationTimeMinutes: null, instructions: '', lines: [{ ingredientId, quantity, unit: 'g', notes: null }] };
  expect((await request('PUT', `/v1/recipes/recipes/${productId}`, body)).status).toBe(200);
}

async function registerStock(name: string, unit: string, ingredientId: string): Promise<string> {
  const id = await createId('/v1/stock/items', { name, unit, kind: 'consumable', minimum: '0' });
  expect((await request('PUT', `/v1/stock/items/${id}/ingredient`, { ingredientId })).status).toBe(200);
  return id;
}

async function entry(itemId: string, quantity: string): Promise<void> {
  expect((await request('POST', '/v1/stock/movements', {
    itemId, quantity, kind: 'entry', fromResourceId: null, toResourceId: null, requestId: crypto.randomUUID(),
  })).status).toBe(200);
}

async function viewStock() {
  const result = await request('GET', `/v1/stock?from=${DAY}&to=${DAY}`);
  expect(result.status).toBe(200);
  return dataOf<{ balances: { itemId: string; resourceId: string | null; quantity: number }[];
    history: { itemId: string; orderId: string | null; kind: string; quantity: number }[] }>(result.body);
}

async function order(items: readonly { menuItemId: string; quantity: number }[], serial: number): Promise<string> {
  const response = await context.request({
    method: 'POST', path: `/v1/public/${SLUG}/table-bookings`, ip: `order-stock-${serial}`,
    body: { guestName: 'Cliente de teste', guestPhone: `(00) 97777-300${serial}`, guestCpf: buildValidCpf(7500 + serial),
      date: DAY, time: '12:00', people: 2, notes: '', acceptsPrivacy: true, items },
  });
  expect(response.status).toBe(201);
  const { orderCode } = dataOf<{ orderCode: string }>(response.body);
  const listed = await request('GET', `/v1/orders?search=${orderCode}`);
  const item = dataOf<{ code: string; id: string; items: { unitPriceCents: number; quantity: number }[] }[]>(listed.body).find((row) => row.code === orderCode);
  if (!item) throw new Error('Pedido não encontrado');
  if (serial === 1) expect(item.items).toEqual(expect.arrayContaining([
    expect.objectContaining({ unitPriceCents: 0, quantity: 2 }),
    expect.objectContaining({ unitPriceCents: 1200, quantity: 1 }),
  ]));
  expect((await request('POST', `/v1/orders/${item.id}/status`, { status: 'confirmed' })).status).toBe(200);
  return item.id;
}

test('debits linked recipe quantities from the depot once for dishes and chosen sides', async () => {
  const tenant = await context.application.services.tenantsService.findBySlugOrUndefined(SLUG);
  if (!tenant) throw new Error('Empresa de teste ausente');
  const menu = new MenuItemsService(createReservadaCatalogModule(database));
  const base = { category: 'Pratos', description: '', priceCents: 4300, isAvailable: true, weekdays: [0, 1, 2, 3, 4, 5, 6],
    serveFrom: null, serveUntil: null, position: 0 };
  const dish = await menu.create({ tenantId: tenant.id, input: { ...base, name: 'Prato de teste', includedSides: 1 } });
  const side = await menu.create({ tenantId: tenant.id, input: { ...base, name: 'Queijo extra', priceCents: 1200, isSoldWithDish: true } });
  const absent = await menu.create({ tenantId: tenant.id, input: { ...base, name: 'Extra não pedido', isSoldWithDish: true } });
  const flour = await createId('/v1/recipes/ingredients', { name: 'Farinha de teste', unit: 'g', costPerUnit: '0.01' });
  const cheese = await createId('/v1/recipes/ingredients', { name: 'Queijo de teste', unit: 'g', costPerUnit: '0.02' });
  const flourStock = await registerStock('Farinha do depósito', 'kg', flour);
  const cheeseStock = await registerStock('Queijo do depósito', 'g', cheese);
  const incompatible = await createId('/v1/stock/items', { name: 'Garrafa', unit: 'l', kind: 'consumable', minimum: '0' });
  expect((await request('PUT', `/v1/stock/items/${incompatible}/ingredient`, { ingredientId: flour })).status).toBe(400);
  await recipe(dish.id, flour, '500', '4');
  await recipe(side.id, cheese, '60', '2');
  await recipe(absent.id, cheese, '100', '1');
  await entry(flourStock, '1');
  await entry(cheeseStock, '50');

  const orderId = await order([{ menuItemId: dish.id, quantity: 2 }, { menuItemId: side.id, quantity: 3 }], 1);
  const preparePath = `/v1/orders/${orderId}/prepare`;
  expect((await request('POST', preparePath)).status).toBe(400);
  const initial = await viewStock();
  expect(initial.history.filter((row) => row.orderId === orderId)).toHaveLength(0);
  expect(initial.balances).toContainEqual({ itemId: flourStock, resourceId: null, quantity: 1000 });

  await entry(cheeseStock, '200');
  const prepared = await Promise.all([request('POST', preparePath), request('POST', preparePath)]);
  expect(prepared.map((response) => response.status)).toEqual([200, 200]);
  expect(dataOf(prepared[0]?.body ?? {})).toMatchObject({ status: 'confirmed', preparedAt: expect.any(String) });
  expect(dataOf((await request('GET', PLANNED)).body)).toEqual([]);
  expect((await request('POST', `/v1/orders/${orderId}/status`, { status: 'delivered' })).status).toBe(200);
  const consumed = await viewStock();
  expect(consumed.history.filter((row) => row.orderId === orderId)).toEqual(expect.arrayContaining([
    expect.objectContaining({ itemId: flourStock, kind: 'consumption', quantity: 250 }),
    expect.objectContaining({ itemId: cheeseStock, kind: 'consumption', quantity: 90000 }),
  ]));
  expect(consumed.history.filter((row) => row.orderId === orderId)).toHaveLength(2);
  expect(consumed.balances).toEqual(expect.arrayContaining([
    { itemId: flourStock, resourceId: null, quantity: 750 }, { itemId: cheeseStock, resourceId: null, quantity: 160000 },
  ]));

  const another = await order([{ menuItemId: dish.id, quantity: 1 }], 2);
  expect(dataOf((await request('GET', PLANNED)).body)).toEqual([{ productId: dish.id, quantity: '1.0000' }]);
  const shopping = await request('POST', '/v1/recipes/shopping-lists', { items: [{ productId: dish.id, quantity: '8' }] });
  expect(shopping.status).toBe(200);
  expect(dataOf(shopping.body)).toMatchObject({ rows: [{ ingredientId: flour, grossQuantity: '1000.0000', stockQuantity: '750.0000', netQuantity: '250.0000' }] });

  expect((await request('POST', `/v1/orders/${another}/status`, { status: 'delivered' })).status).toBe(200);
  expect((await request('POST', `/v1/orders/${another}/status`, { status: 'delivered' })).status).toBe(200);
  expect((await viewStock()).history.filter((row) => row.orderId === another)).toEqual([expect.objectContaining({ itemId: flourStock, quantity: 125 })]);
  expect(dataOf((await request('GET', PLANNED)).body)).toEqual([]);

  const cancelled = await order([{ menuItemId: dish.id, quantity: 1 }], 3);
  expect((await request('POST', `/v1/orders/${cancelled}/status`, { status: 'cancelled' })).status).toBe(200);
  expect((await request('POST', `/v1/orders/${cancelled}/prepare`)).status).toBe(400);
  expect((await viewStock()).history.filter((row) => row.orderId === cancelled)).toEqual([]);
}, HOOK_TIMEOUT_MILLISECONDS);
