// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { sql } from 'drizzle-orm';

import { database } from '@/infra/database/connection';
import { InboundWorker } from '@/modules/whatsapp/postgresInboundQueue';
import { setLogSink } from '@/shared/logging/logger';

import { createTestContext, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

let context: TestContext;

beforeAll(async () => {
  context = await createTestContext();
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
});

async function insertJob(params: { readonly id: string; readonly attempts: number; readonly ageDays: number }): Promise<void> {
  await database.execute(sql`
    INSERT INTO whatsapp_inbound_jobs (job_id, conversation_key, payload, attempts, created_at)
    VALUES (${params.id}, ${`tenant:${params.id}`}, '{"kind":"status","companyId":"c","whatsappNumber":"1"}'::jsonb, ${params.attempts},
      now() - make_interval(days => ${params.ageDays}))`);
}

async function jobIds(): Promise<string[]> {
  const rows = await database.execute(sql`SELECT job_id FROM whatsapp_inbound_jobs ORDER BY job_id`);
  return rows.map((row) => String(row['job_id']));
}

describe('M2 inbound worker upkeep', () => {
  test('maintenance drops expired nonces and jobs that gave up over a week ago, and keeps the rest', async () => {
    await database.execute(sql`INSERT INTO whatsapp_webhook_nonces (key, expires_at) VALUES ('expired', now() - interval '1 minute'), ('fresh', now() + interval '1 hour')`);
    await insertJob({ id: 'old-exhausted', attempts: 8, ageDays: 8 });
    await insertJob({ id: 'recent-exhausted', attempts: 8, ageDays: 1 });
    await insertJob({ id: 'old-retrying', attempts: 3, ageDays: 8 });
    await new InboundWorker({ database, process: async () => undefined }).runMaintenance();
    const nonces = await database.execute(sql`SELECT key FROM whatsapp_webhook_nonces`);
    expect(nonces.map((row) => row['key'])).toEqual(['fresh']);
    expect(await jobIds()).toEqual(['old-retrying', 'recent-exhausted']);
  });

  test('the attempt that exhausts a job logs an error without the contact data', async () => {
    await database.execute(sql`DELETE FROM whatsapp_inbound_jobs`);
    await insertJob({ id: 'last-chance', attempts: 7, ageDays: 0 });
    const lines: string[] = [];
    setLogSink((line) => lines.push(line));
    const worker = new InboundWorker({ database, process: async () => { throw new Error('boom'); } });
    await worker.processNext();
    setLogSink(undefined);
    const output = lines.join('\n');
    expect(output).toContain('inbound job exhausted its attempts');
    expect(output).not.toContain('"whatsappNumber"');
  });
});
