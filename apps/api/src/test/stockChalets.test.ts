// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, expect, test } from 'bun:test';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';

import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

let context: TestContext;
let token: string;
const BASE = '/v1/stock';
const CHECK_IN = '2034-03-10';
const CHECK_OUT = '2034-03-12';

beforeAll(async () => {
  context = await createTestContext();
  token = await context.loginAsOwner();
}, HOOK_TIMEOUT_MILLISECONDS);
afterAll(async () => { await context?.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

function request(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown) {
  return context.request({ method, path, token, ...(body === undefined ? {} : { body }) });
}

async function createId(path: string, body: unknown): Promise<string> {
  const created = await request('POST', path, body);
  expect(created.status).toBe(201);
  return dataOf<{ id: string }>(created.body).id;
}

async function snapshot() {
  const result = await request('GET', `${BASE}?from=2034-03-01&to=2034-03-31`);
  expect(result.status).toBe(200);
  return dataOf<{ balances: { itemId: string; resourceId: string | null; quantity: number }[];
    history: { itemId: string; kind: string; quantity: number }[]; stays: { reservationId: string; resourceId: string }[] }>(result.body);
}

function movement(itemId: string, quantity: string, kind: 'entry' | 'exit' = 'entry') {
  return { itemId, quantity, kind, fromResourceId: null, toResourceId: null, requestId: crypto.randomUUID() };
}

test('stock and a physical chalet retain exact balances through preparation, checkout and retries', async () => {
  const tenant = await context.application.services.tenantsService.findBySlugOrUndefined(environment.DEFAULT_TENANT_SLUG);
  if (!tenant) throw new Error('Empresa de teste ausente');
  const chalet = await createId('/v1/units', { name: 'Chalé Conferência' });
  const otherChalet = await createId('/v1/units', { name: 'Chalé fora da reserva' });
  const pack = await new PackagesService(createReservadaCatalogModule(database)).create({ tenantId: tenant.id, input: {
    name: 'Pacote Chalet Stock', category: 'lodging', priceCents: 40000, priceNote: '', includes: '', capacity: '', notes: '', position: 0, isPaused: false,
  } });
  expect((await request('PUT', `/v1/package-rules/${pack.id}`, { details: {}, resourceIds: [chalet] })).status).toBe(204);
  const reservation = await createId('/v1/reservations', { packageId: pack.id, kind: 'lodging', guestName: 'Hóspede de teste', guestPhone: '00977660017', guestEmail: null, checkIn: CHECK_IN, checkOut: CHECK_OUT, adults: 2, children: 0, childrenAges: [], notes: '' });
  expect((await request('POST', `/v1/reservations/${reservation}/status`, { status: 'confirmed', note: '' })).status).toBe(200);
  expect((await snapshot()).stays).toContainEqual(expect.objectContaining({ reservationId: reservation, resourceId: chalet }));

  const water = await createId(`${BASE}/items`, { name: 'Água', unit: 'un', kind: 'consumable', minimum: '3' });
  const towel = await createId(`${BASE}/items`, { name: 'Toalha', unit: 'un', kind: 'reusable', minimum: '2' });
  const coffee = await createId(`${BASE}/items`, { name: 'Café', unit: 'kg', kind: 'consumable', minimum: '0,25' });

  const entry = movement(water, '10');
  expect((await Promise.all([request('POST', `${BASE}/movements`, entry), request('POST', `${BASE}/movements`, entry)])).map((row) => row.status)).toEqual([200, 200]);
  expect((await request('POST', `${BASE}/movements`, movement(coffee, '1,250'))).status).toBe(200);
  const concurrent = await Promise.all([request('POST', `${BASE}/movements`, movement(coffee, '1', 'exit')), request('POST', `${BASE}/movements`, movement(coffee, '1', 'exit'))]);
  expect(concurrent.map((row) => row.status).sort()).toEqual([200, 400]);

  const lines = [{ itemId: water, quantity: '4' }, { itemId: towel, quantity: '2' }];
  expect((await request('PUT', `${BASE}/chalets/${chalet}/plan`, { lines })).status).toBe(204);
  const stay = `${BASE}/stays/${reservation}/${chalet}`;
  expect((await request('POST', `${BASE}/stays/${reservation}/${otherChalet}/prepare`, { supplied: lines })).status).toBe(400);
  expect((await request('POST', `${stay}/prepare`, { supplied: lines })).status).toBe(400);
  expect((await snapshot()).balances).toContainEqual({ itemId: water, resourceId: null, quantity: 10000 });
  expect((await request('POST', `${BASE}/movements`, movement(towel, '5'))).status).toBe(200);

  expect((await Promise.all([request('POST', `${stay}/prepare`, { supplied: lines }), request('POST', `${stay}/prepare`, { supplied: lines })])).every((row) => row.status === 200)).toBe(true);
  const checkout = [
    { itemId: water, remaining: '1', missing: '0', damaged: '0' },
    { itemId: towel, remaining: '1', missing: '0', damaged: '1' },
  ];
  expect((await request('POST', `${stay}/checkout`, { returned: [checkout[0], { ...checkout[1], damaged: '0' }] })).status).toBe(400);
  expect((await request('POST', `${stay}/checkout`, { returned: checkout })).status).toBe(200);
  expect((await request('POST', `${stay}/checkout`, { returned: checkout })).status).toBe(200);
  const result = await snapshot();
  expect(result.balances).toEqual(expect.arrayContaining([
    { itemId: water, resourceId: null, quantity: 6000 }, { itemId: water, resourceId: chalet, quantity: 1000 },
    { itemId: towel, resourceId: null, quantity: 3000 }, { itemId: towel, resourceId: chalet, quantity: 1000 },
    { itemId: coffee, resourceId: null, quantity: 250 },
  ]));
  expect(result.history.filter((row) => row.kind === 'consumption')).toEqual([expect.objectContaining({ itemId: water, quantity: 3000 })]);
  expect(result.history.filter((row) => row.kind === 'damage')).toEqual([expect.objectContaining({ itemId: towel, quantity: 1000 })]);
}, HOOK_TIMEOUT_MILLISECONDS);
