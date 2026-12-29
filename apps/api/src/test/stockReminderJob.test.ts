// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, expect, test } from 'bun:test';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';
import { STOCK_REMINDER_JOB } from '@/modules/inventory/stockReminderJob';
import { addDaysToIso, readLocalClock } from '@/shared/time/dates';

import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

let context: TestContext;
let token: string;
let connected = false;
const financePhone = '5534999990001';
const operationsPhone = '5534999990002';
const sent: { readonly number: string; readonly text: string }[] = [];
const evolutionFetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const path = new URL(input instanceof Request ? input.url : String(input)).pathname;
  if (path === '/instance/create') return Response.json({ hash: 'line-token' }, { status: 201 });
  if (path.startsWith('/instance/connectionState/')) return Response.json({ instance: { state: connected ? 'open' : 'close' } });
  if (path.startsWith('/message/sendText/')) {
    sent.push(JSON.parse(String(init?.body)) as { readonly number: string; readonly text: string });
    return Response.json({ key: { id: 'stock-reminder' } }, { status: 201 });
  }
  return new Response(null, { status: 404 });
}) as typeof fetch;

beforeAll(async () => {
  context = await createTestContext({ evolutionFetch, environmentOverride: {
    EVOLUTION_BASE_URL: 'https://evolution.example.test', EVOLUTION_GLOBAL_API_KEY: 'evolution-key-for-tests',
    OPERATIONS_FINANCE_WHATSAPP: `+${financePhone}`, OPERATIONS_STOCK_WHATSAPP: `+${operationsPhone}`,
  } });
  token = await context.loginAsOwner();
}, HOOK_TIMEOUT_MILLISECONDS);
afterAll(async () => { await context?.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

function request(method: 'POST' | 'PUT', path: string, body: unknown) {
  return context.request({ method, path, token, body });
}

async function createId(path: string, body: unknown): Promise<string> {
  const response = await request('POST', path, body);
  expect(response.status).toBe(201);
  return dataOf<{ id: string }>(response.body).id;
}

async function addStock(itemId: string, quantity: string, toResourceId: string | null = null): Promise<void> {
  expect((await request('POST', '/v1/stock/movements', {
    itemId, kind: 'entry', quantity, fromResourceId: null, toResourceId, requestId: crypto.randomUUID(),
  })).status).toBe(200);
}

test('Evolution retries for the authorized operations phone with fresh quantities and no allocation twice', async () => {
  const { services, reservationJobs } = context.application;
  const tenant = await services.tenantsService.findBySlugOrUndefined(environment.DEFAULT_TENANT_SLUG);
  if (!tenant) throw new Error('Empresa de teste ausente');
  const tenantId = tenant.id;
  const reference = { type: STOCK_REMINDER_JOB, id: tenantId };
  await services.scheduleStockReminders();
  expect(await reservationJobs.queue.listByReference(reference)).toHaveLength(0);

  expect((await request('POST', '/v1/whatsapp/evolution-lines', { label: 'Pós-venda' })).status).toBe(201);
  const water = await createId('/v1/stock/items', { name: 'Água', unit: 'un', kind: 'consumable', minimum: '5' });
  const coffee = await createId('/v1/stock/items', { name: 'Café', unit: 'kg', kind: 'consumable', minimum: '2' });
  const towel = await createId('/v1/stock/items', { name: 'Toalha', unit: 'un', kind: 'reusable', minimum: '0' });
  const today = readLocalClock({ now: new Date(), timezone: tenant.timezone }).date;
  const tomorrow = addDaysToIso({ isoDate: today, days: 1 });
  const packages = new PackagesService(createReservadaCatalogModule(database));

  async function book(name: string, day: string, itemId: string, quantity: string, confirmed: boolean) {
    const chalet = await createId('/v1/units', { name });
    const pack = await packages.create({ tenantId, input: { name, category: 'lodging', priceCents: 40000,
      priceNote: '', includes: '', capacity: '', notes: '', position: 0, isPaused: false } });
    expect((await request('PUT', `/v1/package-rules/${pack.id}`, { details: {}, resourceIds: [chalet] })).status).toBe(204);
    const lines = [{ itemId, quantity }];
    expect((await request('PUT', `/v1/stock/chalets/${chalet}/plan`, { lines })).status).toBe(204);
    const reservation = await createId('/v1/reservations', { packageId: pack.id, kind: 'lodging', guestName: 'Nome privado de hóspede',
      guestPhone: '00977660017', guestEmail: null, checkIn: day, checkOut: addDaysToIso({ isoDate: day, days: 1 }),
      adults: 2, children: 0, childrenAges: [], notes: '' });
    if (confirmed) expect((await request('POST', `/v1/reservations/${reservation}/status`, { status: 'confirmed', note: '' })).status).toBe(200);
    return { chalet, reservation, lines };
  }

  const first = await book('Chalé Ipê', today, water, '4', true);
  await book('Chalé Cedro', tomorrow, water, '4', true);
  const prepared = await book('Chalé Pronto', tomorrow, towel, '1', true);
  await book('Chalé Pendente', tomorrow, towel, '1', false);
  await addStock(water, '1', first.chalet);
  await addStock(water, '1');
  await addStock(towel, '1');
  expect((await request('POST', `/v1/stock/stays/${prepared.reservation}/${prepared.chalet}/prepare`, { supplied: prepared.lines })).status).toBe(200);

  await Promise.all([services.scheduleStockReminders(), services.scheduleStockReminders()]);
  const jobs = await reservationJobs.queue.listByReference(reference);
  expect(jobs).toHaveLength(1);
  const job = jobs[0]!;
  await reservationJobs.worker.runOnce();
  expect(sent).toHaveLength(0);
  expect((await reservationJobs.queue.listByReference(reference))[0]?.attempts).toBe(1);

  await addStock(coffee, '2');
  await addStock(water, '3');
  connected = true;
  await reservationJobs.queue.reschedule({ idempotencyKey: job.idempotencyKey, runAt: new Date() });
  await reservationJobs.worker.runOnce();
  await services.scheduleStockReminders();
  await reservationJobs.worker.runOnce();
  expect(sent).toHaveLength(1);
  expect(sent[0]?.number).toBe(operationsPhone);
  expect(sent[0]?.text).toContain('Chalé Ipê · entrada hoje\n  Água — conferir 1 un / separar 3 un');
  expect(sent[0]?.text).toContain('Chalé Cedro · entrada amanhã\n  Água — separar 1 un / comprar 3 un');
  expect(sent[0]?.text).toContain('Depósito abaixo do mínimo\n• Água — saldo 4 un / mínimo 5 un');
  for (const ignored of ['Chalé Pronto', 'Chalé Pendente', 'Café', 'Nome privado de hóspede', '00977660017']) {
    expect(sent[0]?.text).not.toContain(ignored);
  }
}, HOOK_TIMEOUT_MILLISECONDS);
