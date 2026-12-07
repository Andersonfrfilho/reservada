// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { auditEvents, tenants } from '@/infra/database/schema';
import { TenantsService } from '@/modules/tenants/tenants.service';
import type { BookingRules } from '@/shared/booking/bookingRules.schema';

import { buildExtraTenantParams, createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

setDefaultTimeout(30_000);

const PATH = '/v1/company/booking-rules';
let context: TestContext;
let ownerToken = '';
let managerToken = '';

async function loginAs(params: { readonly name: string; readonly email: string; readonly role: string }): Promise<string> {
  const password = 'senha-forte-123';
  await context.request({ method: 'POST', path: '/v1/staff', token: ownerToken, body: { ...params, password } });
  const login = await context.request({ method: 'POST', path: '/v1/auth/login', body: { email: params.email, password }, ip: `login-${params.email}` });
  return dataOf<{ accessToken: string }>(login.body).accessToken;
}

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
  managerToken = await loginAs({ name: 'Gerente', email: 'gerente-regras@teste.local', role: 'manager' });
}, HOOK_TIMEOUT_MILLISECONDS);
afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

const readPublicPrepaidFlag = async (): Promise<boolean> => dataOf<{ booking: { isPrepaidEnabled: boolean } }>((await context.request({ method: 'GET', path: `/v1/public/${environment.DEFAULT_TENANT_SLUG}/site` })).body).booking.isPrepaidEnabled;
const read = (token: string) => context.request({ method: 'GET', path: PATH, token });

describe('booking rules routes', () => {
  test('GET returns the product defaults before anything is saved', async () => {
    const response = await read(ownerToken);
    expect(response.status).toBe(200);
    const rules = dataOf<BookingRules>(response.body);
    expect(rules.isPrepaidBookingEnabled).toBe(false);
    expect(await readPublicPrepaidFlag()).toBe(false);
    expect(rules.depositPercent).toBe(50);
    expect(rules.cancellationBands.map((band) => band.minDaysBeforeCheckIn)).toEqual([60, 30, 0]);
  });

  test('PUT saves, GET returns it again, and the audit keeps before and after', async () => {
    const body = { ...dataOf<BookingRules>((await read(ownerToken)).body), isPrepaidBookingEnabled: true, paymentPlan: 'deposit', depositPercent: 30, cancellationBands: [{ minDaysBeforeCheckIn: 15, refundPercent: 80 }] };
    const saved = await context.request({ method: 'PUT', path: PATH, token: ownerToken, body });
    expect(saved.status).toBe(200);
    expect(await readPublicPrepaidFlag()).toBe(true);
    expect(dataOf<BookingRules>((await read(ownerToken)).body)).toMatchObject({ isPrepaidBookingEnabled: true, paymentPlan: 'deposit', depositPercent: 30, cancellationBands: [{ minDaysBeforeCheckIn: 15, refundPercent: 80 }] });
    const [event] = await database.select().from(auditEvents).where(eq(auditEvents.action, 'company.booking_rules_changed'));
    const metadata = event?.metadata as { before: BookingRules; after: BookingRules };
    expect(metadata.before.depositPercent).toBe(50);
    expect(metadata.after.depositPercent).toBe(30);
  });

  test('PUT with several invalid fields answers 400 listing all of them', async () => {
    const response = await context.request({
      method: 'PUT', path: PATH, token: ownerToken,
      body: { depositPercent: 150, balanceDueDaysBeforeCheckIn: -2, cancellationBands: [] },
    });
    expect(response.status).toBe(400);
    const issues = ((response.body['error'] as { details?: { path: string }[] }).details ?? []).map((issue) => issue.path);
    expect(issues).toEqual(expect.arrayContaining(['depositPercent', 'balanceDueDaysBeforeCheckIn', 'cancellationBands']));
  });

  test('a role without company permission gets 403 on read and write, and no token gets 401', async () => {
    expect((await read(managerToken)).status).toBe(403);
    expect((await context.request({ method: 'PUT', path: PATH, token: managerToken, body: {} })).status).toBe(403);
    expect((await context.request({ method: 'GET', path: PATH })).status).toBe(401);
  });

  test('rules are per tenant: saving for one never touches another', async () => {
    const other = await new TenantsService(database).create(buildExtraTenantParams('outra-empresa-regras'));
    const body = { ...dataOf<BookingRules>((await read(ownerToken)).body), depositPercent: 25 };
    expect((await context.request({ method: 'PUT', path: PATH, token: ownerToken, body })).status).toBe(200);
    const [row] = await database.select({ siteSettings: tenants.siteSettings }).from(tenants).where(eq(tenants.id, other.id));
    expect(row?.siteSettings.bookingRules).toBeUndefined();
    expect(dataOf<BookingRules>((await read(ownerToken)).body).depositPercent).toBe(25);
  });
});
