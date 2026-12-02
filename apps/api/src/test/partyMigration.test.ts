// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq, sql } from 'drizzle-orm';

import { database } from '@/infra/database/connection';
import { MIGRATIONS_FOLDER } from '@/infra/database/migrate';
import { reservationCompanions, reservations } from '@/infra/database/schema';

import { createTestContext, dataOf, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

setDefaultTimeout(30_000);

let context: TestContext;
let ownerToken: string;

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

describe('migration 0027: adults and children on the existing reservations', () => {
  test('an old reservation becomes adults = people − child companions, with the ages and the companions placed by group', async () => {
    const created = await context.request({
      method: 'POST', path: '/v1/reservations', token: ownerToken,
      body: { kind: 'event', guestName: 'Maria Exemplo', guestPhone: '00999995001', checkIn: '2031-07-10', guests: 5 },
    });
    const id = dataOf<{ id: string }>(created.body).id;
    // The shape before the migration: only the total, companions numbered in the order they were typed.
    await database.execute(sql`ALTER TABLE reservations DROP CONSTRAINT reservations_party_check`);
    await database.update(reservations).set({ adults: 1, children: 0, childrenAges: [] }).where(eq(reservations.id, id));
    const tenant = (await database.select({ tenantId: reservations.tenantId }).from(reservations).where(eq(reservations.id, id)))[0]?.tenantId ?? '';
    await database.insert(reservationCompanions).values([
      { tenantId: tenant, reservationId: id, position: 0, name: 'Criança Um', ageGroup: 'child', childAge: 6 },
      { tenantId: tenant, reservationId: id, position: 1, name: 'Adulto Um', ageGroup: 'adult' },
      { tenantId: tenant, reservationId: id, position: 2, name: 'Criança Dois', ageGroup: 'child', childAge: null },
    ]);
    const statements = readFileSync(join(MIGRATIONS_FOLDER, '0027_party_adults_children.sql'), 'utf8').split('--> statement-breakpoint');
    for (const statement of statements.filter((candidate) => candidate.trim().startsWith('UPDATE'))) await database.execute(sql.raw(statement));
    const [row] = await database.select().from(reservations).where(eq(reservations.id, id));
    expect(row).toMatchObject({ guests: 5, adults: 3, children: 2, childrenAges: [6, 0] });
    const read = dataOf<{ name: string; ageGroup: string; slot: number; childAge: number | null }[]>((await context.request({ method: 'GET', path: `/v1/reservations/${id}/companions`, token: ownerToken })).body);
    expect(read.map((companion) => [companion.name, companion.ageGroup, companion.slot])).toEqual([['Adulto Um', 'adult', 0], ['Criança Um', 'child', 0], ['Criança Dois', 'child', 1]]);
    await database.execute(sql`ALTER TABLE reservations ADD CONSTRAINT reservations_party_check CHECK (adults >= 1 AND children >= 0 AND guests = adults + children)`);
  });
});
