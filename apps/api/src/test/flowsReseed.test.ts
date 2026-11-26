// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { sql } from 'drizzle-orm';

import { database } from '@/infra/database/connection';

import { createTestContext, dataOf, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

setDefaultTimeout(30_000);

let context: TestContext;
let ownerToken: string;

type GraphRow = { label: string; origin: string; seed_version: string | null; version: number };

async function graphRow(key: string): Promise<GraphRow> {
  const rows = await database.execute<GraphRow>(sql`SELECT label, origin, seed_version, version FROM meta_whatsapp.flow_graphs WHERE key = ${key}`);
  const row = rows[0];
  if (!row) throw new Error(`graph ${key} not found`);
  return row;
}

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
});

describe('seeded graphs follow the seed unless the owner edited them (SDK PR #22)', () => {
  test('the seed creates every graph as seed with a version', async () => {
    const row = await graphRow('lodging');
    expect(row.origin).toBe('seed');
    expect(row.seed_version).toMatch(/^v1-[0-9a-f]{16}$/);
  });

  test('a graph written by an older seed is updated on boot', async () => {
    const current = await graphRow('lodging');
    await database.execute(sql`UPDATE meta_whatsapp.flow_graphs SET label = 'Rótulo antigo', seed_version = 'v1-antiga' WHERE key = 'lodging'`);
    await context.application.initialize();
    const updated = await graphRow('lodging');
    expect(updated.label).not.toBe('Rótulo antigo');
    expect(updated.seed_version).toBe(current.seed_version);
    expect(updated.origin).toBe('seed');
  });

  test('a graph the owner edited is not touched', async () => {
    const graph = dataOf<{ version: number; label: string }>((await context.request({ method: 'GET', path: '/v1/flows/restaurant', token: ownerToken })).body);
    const saved = await context.request({
      method: 'PUT', path: '/v1/flows/restaurant', token: ownerToken, body: { graph: { ...graph, label: 'Cardápio do dono' }, expectedVersion: graph.version },
    });
    expect(saved.status).toBe(200);
    await database.execute(sql`UPDATE meta_whatsapp.flow_graphs SET seed_version = 'v1-antiga' WHERE key = 'restaurant'`);
    await context.application.initialize();
    const row = await graphRow('restaurant');
    expect(row.origin).toBe('edited');
    expect(row.label).toBe('Cardápio do dono');
  });

  test('changing the FAQ keeps the untouched menu graph as seed, with the new question in it', async () => {
    const before = await graphRow('menu');
    const created = await context.request({
      method: 'POST', path: '/v1/bot/faq', token: ownerToken,
      body: { question: 'Aceitam animais?', answer: 'Consulte a equipe.', keywords: ['animais', 'pet'] },
    });
    expect(created.status).toBe(201);
    const after = await graphRow('menu');
    expect(after.origin).toBe('seed');
    expect(after.seed_version).not.toBe(before.seed_version);
    const graph = dataOf<{ nodes: Record<string, unknown> }>((await context.request({ method: 'GET', path: '/v1/flows/menu', token: ownerToken })).body);
    expect(JSON.stringify(graph.nodes)).toContain('Consulte a equipe.');
  });
});
