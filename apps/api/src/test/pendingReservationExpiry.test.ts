// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { database } from '@/infra/database/connection';
import { PendingReservationExpiry } from '@/modules/reservations/pendingReservationExpiry';

import { createTestContext, dataOf, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

setDefaultTimeout(30_000);

let context: TestContext;
let ownerToken: string;

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
}, 30_000);

afterAll(async () => {
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

async function createRequest(params: { readonly phone: string; readonly checkIn: string; readonly checkOut: string }): Promise<{ id: string }> {
  const response = await context.request({
    method: 'POST', path: '/v1/reservations', token: ownerToken,
    body: { kind: 'lodging', guestName: 'Rita Alves', guestPhone: params.phone, checkIn: params.checkIn, checkOut: params.checkOut, guests: 2, notes: '' },
  });
  expect(response.status).toBe(201);
  return dataOf<{ id: string }>(response.body);
}

async function statusOf(id: string): Promise<string> {
  const response = await context.request({ method: 'GET', path: `/v1/reservations/${id}`, token: ownerToken });
  return dataOf<{ status: string }>(response.body).status;
}

describe('PendingReservationExpiry', () => {
  test('cancels a pending request whose stay already began and leaves future ones, twice safely', async () => {
    const stale = await createRequest({ phone: '00988870001', checkIn: '2031-03-04', checkOut: '2031-03-06' });
    const future = await createRequest({ phone: '00988870002', checkIn: '2031-03-20', checkOut: '2031-03-22' });
    const expiry = new PendingReservationExpiry(database, context.application.services.reservationsService, () => new Date('2031-03-05T15:00:00Z'));
    expect(await expiry.runOnce()).toBeGreaterThanOrEqual(1);
    expect(await statusOf(stale.id)).toBe('cancelled');
    expect(await statusOf(future.id)).toBe('pending');
    expect(await expiry.runOnce()).toBe(0);
  });
});
