// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { auditEvents, reservations } from '@/infra/database/schema';
import { TenantsService } from '@/modules/tenants/tenants.service';
import { BUSINESS_TIME_ZONE, addDaysToIso, readLocalClock } from '@/shared/time/dates';

import { buildExtraTenantParams, createTestContext, dataOf, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

setDefaultTimeout(30_000);

let context: TestContext;
let ownerToken: string;
let frontDeskToken: string;
const today = readLocalClock({ now: new Date(), timezone: BUSINESS_TIME_ZONE }).date;

type Situation = { readonly name: string; readonly phone: string; readonly checkIn: string; readonly checkOut: string | null; readonly status: 'pending' | 'confirmed' };
const SITUATIONS: readonly Situation[] = [
  { name: 'Pendente Registro', phone: '(11) 97000-0001', checkIn: '2032-05-10', checkOut: '2032-05-12', status: 'pending' },
  { name: 'Futura Registro', phone: '(11) 97000-0002', checkIn: '2032-06-10', checkOut: '2032-06-12', status: 'confirmed' },
  { name: 'Agora Registro', phone: '(11) 97000-0003', checkIn: addDaysToIso({ isoDate: today, days: -1 }), checkOut: addDaysToIso({ isoDate: today, days: 2 }), status: 'confirmed' },
  { name: 'Passada Registro', phone: '(11) 97000-0004', checkIn: addDaysToIso({ isoDate: today, days: -20 }), checkOut: addDaysToIso({ isoDate: today, days: -18 }), status: 'confirmed' },
];
const NO_RESERVATION = { name: 'Sem Reserva Registro', phone: '(11) 97000-0005' };

async function loginFrontDesk(): Promise<string> {
  const password = 'senha-forte-123';
  await context.request({ method: 'POST', path: '/v1/staff', token: ownerToken, body: { name: 'Recepção', email: 'recepcao-ficha@teste.local', role: 'front_desk', password } });
  const login = await context.request({ method: 'POST', path: '/v1/auth/login', body: { email: 'recepcao-ficha@teste.local', password }, ip: 'login-ficha' });
  return dataOf<{ accessToken: string }>(login.body).accessToken;
}

async function seedSituation(situation: Situation): Promise<void> {
  const created = await context.request({ method: 'POST', path: '/v1/reservations', token: ownerToken, body: {
    kind: 'lodging', packageId: null, guestName: situation.name, guestPhone: situation.phone, checkIn: '2033-01-01', checkOut: '2033-01-03', guests: 2, notes: '', guestEmail: null,
  } });
  expect(created.status).toBe(201);
  const { id } = dataOf<{ id: string }>(created.body);
  await database.update(reservations).set({ checkIn: situation.checkIn, checkOut: situation.checkOut, status: situation.status }).where(eq(reservations.id, id));
}

async function customerIdOf(name: string): Promise<string> {
  const found = await context.request({ method: 'GET', path: `/v1/clients/list?search=${encodeURIComponent(name)}`, token: ownerToken });
  const [first] = dataOf<{ id: string }[]>(found.body);
  expect(first).toBeDefined();
  return first?.id ?? '';
}

async function namesWith(filter: string): Promise<string[]> {
  const response = await context.request({ method: 'GET', path: `/v1/clients/list?perPage=100&search=Registro&reservation=${filter}`, token: frontDeskToken });
  expect(response.status).toBe(200);
  return dataOf<{ name: string }[]>(response.body).map((row) => row.name).sort();
}

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
  frontDeskToken = await loginFrontDesk();
  for (const situation of SITUATIONS) await seedSituation(situation);
  await context.application.customers.useCases.upsertByPhone.execute({ companyId: (await new TenantsService(database).findBySlug(environment.DEFAULT_TENANT_SLUG)).id, number: '5511970000005', name: NO_RESERVATION.name });
  await Bun.sleep(400);
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
});

describe('customer list: Reserva filter', () => {
  test('each situation selects only the customers in it', async () => {
    expect(await namesWith('pending')).toEqual(['Pendente Registro']);
    expect(await namesWith('upcoming')).toEqual(['Futura Registro']);
    expect(await namesWith('staying_now')).toEqual(['Agora Registro']);
    expect(await namesWith('stayed')).toEqual(['Passada Registro']);
    expect(await namesWith('any')).toEqual(['Agora Registro', 'Futura Registro', 'Passada Registro', 'Pendente Registro']);
    expect(await namesWith('none')).toEqual([NO_RESERVATION.name]);
  });

  test('several situations are an OR, and an unknown value is a 400', async () => {
    expect(await namesWith('pending,none')).toEqual(['Pendente Registro', NO_RESERVATION.name]);
    expect((await context.request({ method: 'GET', path: '/v1/clients/list?reservation=nonsense', token: ownerToken })).status).toBe(400);
  });
});

describe('customer record: tabs', () => {
  test('summary, reservations tab with filter, sort and pagination', async () => {
    const id = await customerIdOf('Futura Registro');
    const summary = dataOf<{ reservations: number; maskedCpf: string | null; tags: string[]; firstContactAt: string }>((await context.request({ method: 'GET', path: `/v1/clients/customers/${id}/summary`, token: frontDeskToken })).body);
    expect(summary.reservations).toBe(1);
    expect(summary.tags).toEqual([]);
    expect(summary.firstContactAt).toBeTruthy();
    const tab = await context.request({ method: 'GET', path: `/v1/clients/customers/${id}/reservations?status=confirmed&sortBy=checkIn&sortDirection=desc&perPage=1`, token: frontDeskToken });
    const body = tab.body as unknown as { data: { code: string; status: string }[]; pagination: { total: number; perPage: number } };
    expect(body.data).toHaveLength(1);
    expect(body.pagination).toMatchObject({ total: 1, perPage: 1 });
    const none = await context.request({ method: 'GET', path: `/v1/clients/customers/${id}/reservations?status=cancelled`, token: frontDeskToken });
    expect((none.body as unknown as { data: unknown[] }).data).toHaveLength(0);
    expect((await context.request({ method: 'GET', path: `/v1/clients/customers/${id}/orders`, token: frontDeskToken })).status).toBe(200);
  });

  test('conversations and documents tabs answer for a customer without any', async () => {
    const id = await customerIdOf('Futura Registro');
    expect((await context.request({ method: 'GET', path: `/v1/clients/customers/${id}/conversations`, token: ownerToken })).status).toBe(200);
    expect((await context.request({ method: 'GET', path: `/v1/clients/customers/${id}/documents`, token: ownerToken })).status).toBe(200);
  });

  test('a customer of another company is a 404 in every tab', async () => {
    const other = await new TenantsService(database).create(buildExtraTenantParams('outra-empresa-ficha'));
    const foreign = await context.application.customers.useCases.upsertByPhone.execute({ companyId: other.id, number: '5511977771111', name: 'Estranha Ficha' });
    for (const tab of ['summary', 'reservations', 'orders', 'conversations', 'documents']) {
      expect((await context.request({ method: 'GET', path: `/v1/clients/customers/${foreign.id}/${tab}`, token: ownerToken })).status).toBe(404);
    }
    const write = await context.request({ method: 'PUT', path: `/v1/clients/customers/${foreign.id}/annotations`, token: ownerToken, body: { tags: ['x'], notes: '' } });
    expect(write.status).toBe(404);
  });
});

describe('customer record: tags and notes', () => {
  test('front desk reads but cannot edit; the owner saves, it reads back and is audited without the content', async () => {
    const id = await customerIdOf('Pendente Registro');
    const path = `/v1/clients/customers/${id}`;
    expect((await context.request({ method: 'PUT', path: `${path}/annotations`, token: frontDeskToken, body: { tags: ['vip'], notes: '' } })).status).toBe(403);
    expect((await context.request({ method: 'PUT', path: `${path}/annotations`, token: ownerToken, body: { tags: ['vip', 'alérgico a amendoim', 'vip'], notes: 'Prefere chalé mais quieto' } })).status).toBe(200);
    const summary = dataOf<{ tags: string[]; notes: string }>((await context.request({ method: 'GET', path: `${path}/summary`, token: frontDeskToken })).body);
    expect(summary).toMatchObject({ tags: ['vip', 'alérgico a amendoim'], notes: 'Prefere chalé mais quieto' });
    const trail = await database.select().from(auditEvents).where(eq(auditEvents.action, 'customer.annotations_changed'));
    expect(trail.length).toBeGreaterThan(0);
    expect(JSON.stringify(trail)).not.toContain('chalé');
    expect((await context.request({ method: 'PUT', path: `${path}/annotations`, token: ownerToken, body: { tags: ['a,b'], notes: '' } })).status).toBe(400);
  });
});
