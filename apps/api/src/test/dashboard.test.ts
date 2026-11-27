// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { database } from '@/infra/database/connection';
import { reservations } from '@/infra/database/schema';
import { countBillableUnits } from '@/modules/dashboard/dashboard.service';
import type { DashboardView } from '@/modules/dashboard/dashboard.types';
import { TenantsService } from '@/modules/tenants/tenants.service';

import { buildExtraTenantParams, createTestContext, dataOf, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

setDefaultTimeout(30_000);

// 12:00 in São Paulo of 2031-04-10.
const NOW = new Date('2031-04-10T15:00:00Z');
const TODAY = '2031-04-10';
let context: TestContext;
let ownerToken: string;
let lodging: { id: string; priceCents: number | null };

beforeAll(async () => {
  context = await createTestContext({ now: () => NOW });
  ownerToken = await context.loginAsOwner();
  const packages = dataOf<{ id: string; category: string; priceCents: number | null }[]>((await context.request({ method: 'GET', path: '/v1/packages', token: ownerToken })).body);
  const found = packages.find((item) => item.category === 'lodging' && item.priceCents !== null);
  if (!found) throw new Error('the example pack has no priced lodging package');
  lodging = found;
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

async function createReservation(params: { readonly checkIn: string; readonly checkOut: string | null; readonly kind?: 'lodging' | 'event'; readonly isConfirmed?: boolean; readonly name?: string }): Promise<string> {
  const created = await context.request({
    method: 'POST', path: '/v1/reservations', token: ownerToken,
    body: { kind: params.kind ?? 'lodging', packageId: lodging.id, guestName: params.name ?? 'Hóspede Painel', guestPhone: `00${Math.floor(900_000_000 + Math.random() * 99_999_999)}`, checkIn: params.checkIn, checkOut: params.checkOut, guests: 2 },
  });
  expect(created.status).toBe(201);
  const { id } = dataOf<{ id: string }>(created.body);
  if (params.isConfirmed) expect((await context.request({ method: 'POST', path: `/v1/reservations/${id}/status`, token: ownerToken, body: { status: 'confirmed' } })).status).toBe(200);
  return id;
}

async function loadDashboard(query = '', token = ownerToken): Promise<DashboardView> {
  const response = await context.request({ method: 'GET', path: `/v1/dashboard${query}`, token });
  expect(response.status).toBe(200);
  return dataOf<DashboardView>(response.body);
}

describe('billable units (price x nights)', () => {
  test('lodging bills nights, events bill days, a missing check-out is one', () => {
    expect(countBillableUnits({ kind: 'lodging', checkIn: '2031-04-10', checkOut: '2031-04-13' })).toBe(3);
    expect(countBillableUnits({ kind: 'event', checkIn: '2031-04-10', checkOut: '2031-04-11' })).toBe(2);
    expect(countBillableUnits({ kind: 'event', checkIn: '2031-04-10', checkOut: null })).toBe(1);
    expect(countBillableUnits({ kind: 'lodging', checkIn: '2031-04-10', checkOut: '2031-04-10' })).toBe(1);
  });
});

describe('GET /v1/dashboard', () => {
  test('requires a session', async () => {
    expect((await context.request({ method: 'GET', path: '/v1/dashboard' })).status).toBe(401);
  });

  test('counts today by the São Paulo day, separating what still waits for confirmation', async () => {
    await createReservation({ checkIn: TODAY, checkOut: '2031-04-12', isConfirmed: true });
    await createReservation({ checkIn: TODAY, checkOut: '2031-04-11' });
    await createReservation({ checkIn: '2031-04-08', checkOut: TODAY, isConfirmed: true });
    const view = await loadDashboard();
    expect(view.today).toBe(TODAY);
    expect(view.agenda?.checkIns).toEqual({ total: 2, pending: 1 });
    expect(view.agenda?.checkOuts).toEqual({ total: 1, pending: 0 });
    expect(view.agenda?.tableBookings).toEqual({ total: 0, pending: 0 });
    expect(view.advanceOrders).toEqual({ total: 0, pending: 0 });
  });

  test('lists waiting reservations oldest first and counts the whole queue', async () => {
    const before = await loadDashboard();
    const first = await createReservation({ checkIn: '2031-05-02', checkOut: '2031-05-04', name: 'Primeiro da Fila' });
    const second = await createReservation({ checkIn: '2031-05-09', checkOut: '2031-05-10', name: 'Segundo da Fila' });
    const view = await loadDashboard();
    expect(view.waiting?.pendingTotal).toBe((before.waiting?.pendingTotal ?? 0) + 2);
    const ids = view.waiting?.items.map((item) => item.id) ?? [];
    expect(ids.indexOf(first)).toBeLessThan(ids.indexOf(second));
    expect(view.waiting?.items.find((item) => item.id === first)).toMatchObject({ guestName: 'Primeiro da Fila', kind: 'lodging', requestType: 'reservation' });
  });

  test('occupancy folds confirmed nights of the next 14 days per package, in one pass', async () => {
    await createReservation({ checkIn: '2031-04-14', checkOut: '2031-04-16', isConfirmed: true });
    const view = await loadDashboard();
    const row = view.occupancy?.rows.find((item) => item.packageId === lodging.id);
    expect(view.occupancy).toMatchObject({ from: TODAY, to: '2031-04-24', days: 14 });
    // The stays confirmed above: 10-12 and 14-16 (2 nights each) plus the one that ends today (none inside the window).
    expect(row?.occupiedDays).toBe(4);
    expect(row?.percent).toBe(29);
  });

  test('estimated value is list price x nights of confirmed stays that start in the period, and is labelled by count', async () => {
    const month = await loadDashboard('?from=2031-04-01&to=2031-04-30');
    expect(month.period).toEqual({ from: '2031-04-01', to: '2031-04-30' });
    expect(month.estimatedValue?.reservations).toBe(3);
    expect(month.estimatedValue?.cents).toBe((lodging.priceCents ?? 0) * (2 + 2 + 2));
    expect(month.estimatedValue?.withoutPrice).toBe(0);
    const empty = await loadDashboard('?from=2031-06-01&to=2031-06-30');
    expect(empty.estimatedValue).toEqual({ cents: 0, reservations: 0, withoutPrice: 0 });
    expect((await loadDashboard()).period).toEqual({ from: '2031-04-01', to: '2031-04-30' });
  });

  test('rejects a reversed period, a bad date and an unknown unit', async () => {
    expect((await context.request({ method: 'GET', path: '/v1/dashboard?from=2031-04-20&to=2031-04-10', token: ownerToken })).status).toBe(400);
    expect((await context.request({ method: 'GET', path: '/v1/dashboard?from=10/04/2031', token: ownerToken })).status).toBe(400);
    expect((await context.request({ method: 'GET', path: `/v1/dashboard?unitId=${randomUUID()}`, token: ownerToken })).status).toBe(404);
    const view = await loadDashboard();
    expect(view.units).toHaveLength(1);
    expect((await context.request({ method: 'GET', path: `/v1/dashboard?unitId=${view.units[0]?.id}`, token: ownerToken })).status).toBe(200);
  });

  test('never counts another company', async () => {
    const before = await loadDashboard();
    const other = await new TenantsService(database).create(buildExtraTenantParams('outro-estabelecimento-dashboard'));
    await database.insert(reservations).values({
      tenantId: other.id, code: 'DASH-OUT01', channel: 'panel', kind: 'lodging', guestName: 'De Outra Empresa', guestPhone: '00911110000', checkIn: TODAY, checkOut: '2031-04-12', guests: 2, adults: 2, status: 'confirmed',
    });
    const after = await loadDashboard();
    expect(after.agenda).toEqual(before.agenda);
    expect(after.waiting?.pendingTotal).toBe(before.waiting?.pendingTotal ?? 0);
    expect(after.estimatedValue).toEqual(before.estimatedValue);
  });

  test('each block follows the permission of its screen: front desk sees the day but not the activity trail', async () => {
    await context.request({ method: 'POST', path: '/v1/staff', token: ownerToken, body: { name: 'Recepção Painel', email: 'recepcao-dashboard@teste.local', password: 'recepcao-123', role: 'front_desk' } });
    const login = await context.request({ method: 'POST', path: '/v1/auth/login', body: { email: 'recepcao-dashboard@teste.local', password: 'recepcao-123' }, ip: 'dashboard-front-desk' });
    const frontDesk = await loadDashboard('', dataOf<{ accessToken: string }>(login.body).accessToken);
    expect(frontDesk.agenda).not.toBeNull();
    expect(frontDesk.waiting).not.toBeNull();
    expect(frontDesk.recent).toBeNull();
    expect((await loadDashboard()).recent?.length).toBeGreaterThan(0);
  });
});
