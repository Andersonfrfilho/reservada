// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { readFileSync } from 'node:fs';

import type { DeliveryAttemptResult, EmailDriverPort, SendEmailParams } from '@adatechnology/notification-contracts';
import { afterEach, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { sql } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { MIGRATIONS_FOLDER } from '@/infra/database/migrate';
import { createReservadaNotificationModule } from '@/modules/notification/notificationModule';
import { createNotificationRuntime, type NotificationRuntime } from '@/modules/notification/notificationRuntime';
import { createDeliveryQueue } from '@/modules/notification/deliveryQueue';

import { createTestContext, dataOf, type TestContext } from './testApplication';

setDefaultTimeout(40_000);

const RETRY_AFTER_SECONDS = 2;
type HistoryItem = { status: string; statusLabel: string; attempt: number; retry: { nextAttempt: number; maximumAttempts: number; nextAttemptAt: string | null } | null };

function scriptedDriver(outcomes: readonly DeliveryAttemptResult[]): { readonly driver: EmailDriverPort; readonly calls: SendEmailParams[] } {
  const calls: SendEmailParams[] = [];
  const driver: EmailDriverPort = {
    driver: 'scripted',
    send: async (params) => {
      calls.push(params);
      return outcomes[calls.length - 1] ?? { outcome: 'sent', providerMessageId: `scripted-${calls.length}` };
    },
  };
  return { driver, calls };
}

async function waitUntil(condition: () => Promise<boolean> | boolean): Promise<void> {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    if (await condition()) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('condition not met in time');
}

async function emailDeliveries(): Promise<{ id: string; status: string; attempt: number }[]> {
  return (await database.execute(sql`SELECT id, status, attempt FROM notification.deliveries WHERE channel = 'email' ORDER BY created_at`)) as unknown as { id: string; status: string; attempt: number }[];
}

async function pendingJobs(): Promise<number> {
  const [row] = await database.execute(sql`SELECT count(*)::int AS total FROM notification.queue_jobs WHERE status = 'pending'`);
  return Number(row?.['total']);
}

// A second process of the same app: its own module, queue and worker over the same database.
function startRestartedProcess(driver: EmailDriverPort): NotificationRuntime {
  const queue = createDeliveryQueue({ database, pollIntervalMs: 100 });
  const module = createReservadaNotificationModule({ database, environment, emailDriver: driver, queue });
  const runtime = createNotificationRuntime({ database, module, queue });
  runtime.start();
  return runtime;
}

async function requestPasswordReset(outcomes: readonly DeliveryAttemptResult[]): Promise<{ context: TestContext; calls: SendEmailParams[] }> {
  const { driver, calls } = scriptedDriver(outcomes);
  const context = await createTestContext({ emailProvider: driver });
  const response = await context.request({ method: 'POST', path: '/v1/auth/password-reset/request', ip: 'queue-1', body: { email: environment.SEED_OWNER_EMAIL } });
  expect(response.status).toBeLessThan(300);
  return { context, calls };
}

const RETRIABLE_ONCE: readonly DeliveryAttemptResult[] = [{ outcome: 'retriable', errorCode: 'provider_unavailable', retryAfterSeconds: RETRY_AFTER_SECONDS }];
let runtimes: NotificationRuntime[] = [];
let contexts: TestContext[] = [];

afterEach(async () => {
  for (const runtime of runtimes) await runtime.stop();
  for (const context of contexts) await context.stop();
  runtimes = [];
  contexts = [];
});

describe('durable delivery queue', () => {
  test('a delivery that failed retriably is retried by a restarted process, and the panel shows the wait', async () => {
    const { context, calls } = await requestPasswordReset(RETRIABLE_ONCE);
    contexts.push(context);
    await waitUntil(() => calls.length === 1);
    await waitUntil(async () => (await emailDeliveries()).some((delivery) => delivery.status === 'queued' && delivery.attempt === 1));
    await context.application.notificationRuntime.stop(); // the process dies while the retry is waiting

    const token = await context.loginAsOwner();
    const history = dataOf<HistoryItem[]>((await context.request({ method: 'GET', path: '/v1/message-history', token })).body);
    const waiting = history.find((item) => item.status === 'queued');
    expect(waiting?.statusLabel).toBe('Aguardando nova tentativa · 2 de 5');
    expect(waiting?.retry?.nextAttemptAt).toBeTruthy();
    expect(await pendingJobs()).toBe(1);

    const restarted = scriptedDriver([]);
    runtimes.push(startRestartedProcess(restarted.driver));
    await waitUntil(async () => (await emailDeliveries()).every((delivery) => delivery.status === 'sent'));
    expect(calls).toHaveLength(1);
    expect(restarted.calls).toHaveLength(1);
    expect(await pendingJobs()).toBe(0);
  });

  test('a delivery whose job was lost is put back by the stuck sweep', async () => {
    const { context, calls } = await requestPasswordReset(RETRIABLE_ONCE);
    contexts.push(context);
    await waitUntil(() => calls.length === 1);
    await waitUntil(async () => (await pendingJobs()) === 1);
    await context.application.notificationRuntime.stop();
    await database.execute(sql`DELETE FROM notification.queue_jobs`);
    await database.execute(sql`UPDATE notification.deliveries SET updated_at = now() - interval '11 minutes' WHERE status = 'queued'`);

    expect(await context.application.notificationRuntime.runScheduleOnce('notification:requeue-stuck')).toBe(true);
    expect(await pendingJobs()).toBe(1);
    const restarted = scriptedDriver([]);
    runtimes.push(startRestartedProcess(restarted.driver));
    await waitUntil(async () => (await emailDeliveries()).every((delivery) => delivery.status === 'sent'));
    expect(restarted.calls).toHaveLength(1);
  });

  test('a delivery that exhausts its retries raises an alert in the team bell', async () => {
    const permanent: readonly DeliveryAttemptResult[] = [{ outcome: 'permanent', errorCode: 'smtp_550' }];
    const { context, calls } = await requestPasswordReset(permanent);
    contexts.push(context);
    await waitUntil(() => calls.length === 1);
    const token = await context.loginAsOwner();
    await waitUntil(async () => {
      const response = await context.request({ method: 'GET', path: '/v1/notifications', token });
      return JSON.stringify(response.body).includes('Não foi possível enviar um e-mail');
    });
  });

  test('migration 0041 moves the pending jobs of the old queue into the package queue, once', async () => {
    const context = await createTestContext();
    contexts.push(context);
    await context.application.notificationRuntime.stop();
    await database.execute(sql`TRUNCATE notification.queue_jobs, notification_queue_jobs`);
    const pendingId = '00000000-0000-4000-8000-0000000000a1';
    const doneId = '00000000-0000-4000-8000-0000000000a2';
    for (const [deliveryId, status] of [[pendingId, 'pending'], [doneId, 'done']] as const) {
      await database.execute(sql`INSERT INTO notification_queue_jobs (delivery_id, notification_id, company_id, channel, attempt, status)
        VALUES (${deliveryId}::uuid, ${deliveryId}::uuid, ${deliveryId}::uuid, 'email', 2, ${status})`);
    }
    const migration = readFileSync(`${MIGRATIONS_FOLDER}/0041_notification_queue_to_package.sql`, 'utf8');
    await database.execute(sql.raw(migration));
    await database.execute(sql.raw(migration));
    const moved = await database.execute(sql`SELECT delivery_id, attempt, status FROM notification.queue_jobs`);
    expect(moved).toHaveLength(1);
    expect(moved[0]).toMatchObject({ delivery_id: pendingId, attempt: 2, status: 'pending' });
    await database.execute(sql`TRUNCATE notification.queue_jobs, notification_queue_jobs`);
  });

  test('only one instance runs a schedule at a time', async () => {
    const context = await createTestContext();
    contexts.push(context);
    await context.application.notificationRuntime.stop();
    let hasRunWhileLocked = true;
    await database.transaction(async (transaction) => {
      await transaction.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended('notification-schedule:notification:dispatch-due', 0))`);
      hasRunWhileLocked = await context.application.notificationRuntime.runScheduleOnce('notification:dispatch-due');
    });
    expect(hasRunWhileLocked).toBe(false);
    expect(await context.application.notificationRuntime.runScheduleOnce('notification:dispatch-due')).toBe(true);
  });
});
