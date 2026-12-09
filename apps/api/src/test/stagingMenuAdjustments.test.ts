// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { and, eq } from 'drizzle-orm';

import { database } from '@/infra/database/connection';
import { botMenuOptions, tenants } from '@/infra/database/schema';
import { pauseStagingMenuOptions } from '@/infra/database/stagingMenuAdjustments';

import { createTestContext, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

let context: TestContext;
let tenantId = '';

beforeAll(async () => {
  context = await createTestContext();
  const [tenant] = await database.select({ id: tenants.id }).from(tenants);
  tenantId = tenant?.id ?? '';
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => { await context.stop(); });

describe('staging menu adjustments', () => {
  test('pauses only the team call, the restaurant, the advance order and the FAQ, and is idempotent', async () => {
    const rows = () => database.select({ action: botMenuOptions.action, isPaused: botMenuOptions.isPaused }).from(botMenuOptions).where(eq(botMenuOptions.tenantId, tenantId));
    await database.update(botMenuOptions).set({ isPaused: false }).where(eq(botMenuOptions.tenantId, tenantId));
    const before = (await rows()).length;
    await pauseStagingMenuOptions({ database, tenantId });
    const after = await rows();
    expect(after).toHaveLength(before);
    for (const row of after) expect(row.isPaused).toBe(['human', 'restaurant_menu', 'advance_order', 'faq'].includes(row.action));
    expect(await pauseStagingMenuOptions({ database, tenantId })).toBe(0);
    await database.update(botMenuOptions).set({ isPaused: false }).where(and(eq(botMenuOptions.tenantId, tenantId)));
  });
});
