// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { messages, sessions } from '@adatechnology/meta-whatsapp-module';
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { and, eq, sql } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { botMenuOptions, tenants } from '@/infra/database/schema';
import { seedMenuOptions, seedPrototypeLodging } from '@/infra/database/seed';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';
import { STAFF_ROLE, STAFF_STATUS } from '@/modules/staff/shared/permissions.constant';
import { LastOwnerError } from '@/modules/staff/shared/staff.errors';
import { ValidationError } from '@/shared/errors/AppError';

import { createTestContext, dataOf, type TestContext } from './testApplication';

// Fixes asked by the T4.2 review that need the application and a database.
let context: TestContext;
let ownerToken: string;
let tenantId = '';

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
  const [tenant] = await database.select({ id: tenants.id }).from(tenants);
  tenantId = tenant?.id ?? '';
});

afterAll(async () => {
  await context.stop();
});

const stay = (overrides: Record<string, unknown>) => ({
  kind: 'lodging', packageId: null, guestName: 'Lia Costa', guestPhone: '35999990001', guestEmail: null,
  checkIn: '2031-05-01', checkOut: '2031-05-03', guests: 2, notes: '', ...overrides,
});

describe('L3 a stay needs a departure after the arrival', () => {
  test('the panel refuses a lodging with the same day, an earlier day or no departure; an event may have none', async () => {
    const create = (overrides: Record<string, unknown>) => context.request({ method: 'POST', path: '/v1/reservations', token: ownerToken, body: stay(overrides) });
    expect((await create({ checkOut: '2031-05-01' })).status).toBe(400);
    expect((await create({ checkOut: '2031-04-30' })).status).toBe(400);
    expect((await create({ checkOut: null })).status).toBe(400);
    expect((await create({})).status).toBe(201);
    expect((await create({ kind: 'event', checkOut: null })).status).toBe(201);
  });

  test('the service refuses the same rule for the site channel', async () => {
    const { reservationsService } = context.application.services;
    await expect(reservationsService.create({ tenantId, channel: 'site', input: { ...stay({ checkOut: '2031-05-01' }), kind: 'lodging' } as never }))
      .rejects.toBeInstanceOf(ValidationError);
  });
});

describe('L5 the last owner rule holds under concurrent demotions', () => {
  test('two owners demoting each other at once leave one active owner', async () => {
    const { staffUsersService } = context.application.services;
    const actor = { tenantId, ip: 'test' };
    const second = await staffUsersService.create({ ...actor, actorId: '00000000-0000-4000-8000-000000000001', name: 'Segundo Dono', email: 'segundo@teste.local', password: 'senha-forte-123', role: STAFF_ROLE.OWNER });
    const first = (await staffUsersService.list(tenantId)).find((member) => member.email === environment.SEED_OWNER_EMAIL?.toLowerCase());
    const outcomes = await Promise.allSettled([
      staffUsersService.update({ ...actor, actorId: second.id, staffId: first?.id ?? '', status: STAFF_STATUS.INACTIVE }),
      staffUsersService.update({ ...actor, actorId: first?.id ?? '', staffId: second.id, status: STAFF_STATUS.INACTIVE }),
    ]);
    expect(outcomes.filter((outcome) => outcome.status === 'fulfilled')).toHaveLength(1);
    expect(outcomes.filter((outcome) => outcome.status === 'rejected' && outcome.reason instanceof LastOwnerError)).toHaveLength(1);
    const activeOwners = (await staffUsersService.list(tenantId)).filter((member) => member.role === STAFF_ROLE.OWNER && member.status === STAFF_STATUS.ACTIVE);
    expect(activeOwners).toHaveLength(1);
  });
});

describe('L5 message pages by (createdAt, id)', () => {
  test('messages that share a database timestamp (microseconds) are never skipped between pages', async () => {
    const [session] = await database.insert(sessions).values({ companyId: tenantId, whatsappNumber: '5535999990077' } as never).returning();
    const ids = Array.from({ length: 5 }, (_, index) => `00000000-0000-4000-8000-00000000010${index}`);
    await database.insert(messages).values(ids.map((id, index) => ({
      id, companyId: tenantId, sessionId: session?.id ?? '', whatsappNumber: '5535999990077', direction: 'inbound', sender: 'customer',
      type: 'text', content: `m${index}`,
    })) as never);
    const fetchPage = async (beforeId?: string) => dataOf<{ id: string }[]>((await context.request({
      method: 'GET', path: `/v1/conversations/${session?.id}/messages?limit=2${beforeId ? `&beforeId=${beforeId}` : ''}`, token: ownerToken,
    })).body);
    const seen: string[] = [];
    let cursor: string | undefined;
    for (let round = 0; round < 5; round += 1) {
      const page = await fetchPage(cursor);
      if (page.length === 0) break;
      seen.push(...page.map((message) => message.id));
      cursor = page[0]?.id;
    }
    const stamps = await database.execute(sql`SELECT count(DISTINCT created_at)::int AS distinct_stamps FROM meta_whatsapp.messages WHERE session_id = ${session?.id}`);
    expect(stamps[0]?.['distinct_stamps']).toBe(1);
    expect(new Set(seen)).toEqual(new Set(ids));
    expect(seen).toHaveLength(ids.length);
  });

  test('the panel sends the cursor as before (milliseconds) plus beforeId, and the pages still do not skip or repeat', async () => {
    const [session] = await database.insert(sessions).values({ companyId: tenantId, whatsappNumber: '5535999990078' } as never).returning();
    const ids = Array.from({ length: 5 }, (_, index) => `00000000-0000-4000-8000-00000000020${index}`);
    await database.insert(messages).values(ids.map((id, index) => ({
      id, companyId: tenantId, sessionId: session?.id ?? '', whatsappNumber: '5535999990078', direction: 'inbound', sender: 'customer',
      type: 'text', content: `n${index}`,
    })) as never);
    const fetchPage = async (cursor?: { readonly id: string; readonly timestamp: string }) => {
      const query = cursor ? `&before=${new Date(cursor.timestamp).getTime()}&beforeId=${cursor.id}` : '';
      const response = await context.request({ method: 'GET', path: `/v1/conversations/${session?.id}/messages?limit=2${query}`, token: ownerToken });
      expect(response.status).toBe(200);
      return dataOf<{ id: string; timestamp: string }[]>(response.body);
    };
    const seen: string[] = [];
    let cursor: { id: string; timestamp: string } | undefined;
    for (let round = 0; round < 5; round += 1) {
      const page = await fetchPage(cursor);
      if (page.length === 0) break;
      seen.push(...page.map((message) => message.id));
      cursor = page[0];
    }
    expect(new Set(seen)).toEqual(new Set(ids));
    expect(seen).toHaveLength(ids.length);
  });
});

describe('M3 existing tenants get the site link option from the seed', () => {
  test('a missing site_link row is created once, in place, and a second run changes nothing', async () => {
    await database.delete(botMenuOptions).where(and(eq(botMenuOptions.tenantId, tenantId), eq(botMenuOptions.action, 'site_link')));
    expect(await seedMenuOptions({ database, environment })).toEqual({ created: 1 });
    expect(await seedMenuOptions({ database, environment })).toEqual({ created: 0 });
    const options = await database.select({ action: botMenuOptions.action, position: botMenuOptions.position }).from(botMenuOptions)
      .where(eq(botMenuOptions.tenantId, tenantId));
    const ordered = [...options].sort((first, second) => first.position - second.position).map((option) => option.action);
    expect(ordered.indexOf('site_link')).toBe(ordered.indexOf('reservation_request') + 1);
    expect(new Set(options.map((option) => option.position)).size).toBe(options.length);
  });
});

describe('L3 prototype lodging is demo data', () => {
  test('production never gets the chalets; any other environment does, once', async () => {
    const packages = new PackagesService(createReservadaCatalogModule(database));
    const production = { ...environment, NODE_ENV: 'production' as const };
    expect(await seedPrototypeLodging({ database, environment: production })).toEqual({ created: 0 });
    expect((await packages.list({ tenantId })).some((item) => item.name.startsWith('Chalé'))).toBe(false);
    expect((await seedPrototypeLodging({ database, environment })).created).toBeGreaterThan(0);
    expect(await seedPrototypeLodging({ database, environment })).toEqual({ created: 0 });
  });
});
