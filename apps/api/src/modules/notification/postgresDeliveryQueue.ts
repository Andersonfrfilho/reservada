// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { NotificationJob, QueuePort } from '@adatechnology/notification-contracts';
import { sql } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';

import { QUEUE_JOB_STATUS } from './deliveryQueue.constant';

// Temporary in-app copy of the SDK's createPostgresQueue (notification-module `queue/postgres`, PR #62): same behavior, table in `public`. Swap it for the package once published.
const logger = createLogger('notification-queue');
const POLL_INTERVAL_MS = 1_000;
const LEASE_SECONDS = 120;
const MAXIMUM_CLAIMS = 8;
const BACKOFF_BASE_SECONDS = 5;
const RETENTION_DAYS = 7;
const CLOSE_TIMEOUT_MS = 10_000;
const PURGE_INTERVAL_MS = 60 * 60 * 1_000;

export type PostgresDeliveryQueueParams = {
  readonly database: Database;
  readonly pollIntervalMs?: number;
  readonly leaseSeconds?: number;
  readonly concurrency?: number;
};

export type PostgresDeliveryQueue = QueuePort & { readonly purgeFinished: () => Promise<number> };

type ClaimedRow = { readonly id: string; readonly delivery_id: string; readonly notification_id: string; readonly company_id: string; readonly channel: string; readonly attempt: number; readonly claims: number };

function toJob(row: ClaimedRow): NotificationJob {
  return { notificationId: row.notification_id, deliveryId: row.delivery_id, companyId: row.company_id, channel: row.channel, attempt: Number(row.attempt) } as NotificationJob;
}

export function createPostgresDeliveryQueue(params: PostgresDeliveryQueueParams): PostgresDeliveryQueue {
  const { database } = params;
  const pollIntervalMs = params.pollIntervalMs ?? POLL_INTERVAL_MS;
  const leaseSeconds = params.leaseSeconds ?? LEASE_SECONDS;
  const concurrency = Math.max(1, params.concurrency ?? 1);
  let handler: ((job: NotificationJob) => Promise<void>) | undefined;
  let isRunning = false;
  let lastMaintenanceAt = 0;
  const wakeUps = new Set<() => void>();
  const loops: Promise<void>[] = [];

  async function claimNext(): Promise<ClaimedRow | undefined> {
    const rows = await database.execute(sql`
      UPDATE notification_queue_jobs AS job
      SET locked_until = now() + make_interval(secs => ${leaseSeconds}::double precision), claims = job.claims + 1, updated_at = now()
      WHERE job.id = (
        SELECT candidate.id FROM notification_queue_jobs AS candidate
        WHERE candidate.status = ${QUEUE_JOB_STATUS.PENDING} AND candidate.run_at <= now() AND candidate.claims < ${MAXIMUM_CLAIMS}::int
          AND (candidate.locked_until IS NULL OR candidate.locked_until < now())
        ORDER BY candidate.run_at, candidate.created_at
        LIMIT 1
        FOR UPDATE SKIP LOCKED
      )
      RETURNING job.id, job.delivery_id, job.notification_id, job.company_id, job.channel, job.attempt::int AS attempt, job.claims::int AS claims`);
    return rows[0] as ClaimedRow | undefined;
  }

  async function markDone(id: string): Promise<void> {
    await database.execute(sql`UPDATE notification_queue_jobs SET status = ${QUEUE_JOB_STATUS.DONE}, locked_until = NULL, finished_at = now(), updated_at = now() WHERE id = ${id}::uuid`);
  }

  // The handler threw (infrastructure defect): back off exponentially and give up after MAXIMUM_CLAIMS. Only the error name is stored.
  async function markFailedAttempt(params: { readonly row: ClaimedRow; readonly error: unknown }): Promise<void> {
    const isExhausted = Number(params.row.claims) >= MAXIMUM_CLAIMS;
    const delaySeconds = BACKOFF_BASE_SECONDS * 2 ** (Number(params.row.claims) - 1);
    await database.execute(sql`
      UPDATE notification_queue_jobs
      SET status = ${isExhausted ? QUEUE_JOB_STATUS.FAILED : QUEUE_JOB_STATUS.PENDING}, locked_until = NULL,
          run_at = now() + make_interval(secs => ${delaySeconds}::double precision), last_error = ${describeError(params.error)},
          finished_at = CASE WHEN ${isExhausted} THEN now() ELSE NULL END, updated_at = now()
      WHERE id = ${params.row.id}::uuid`);
    if (isExhausted) logger.error('delivery job exhausted its claims', { deliveryId: params.row.delivery_id });
  }

  async function purgeFinished(): Promise<number> {
    const rows = await database.execute(sql`
      DELETE FROM notification_queue_jobs
      WHERE status IN (${QUEUE_JOB_STATUS.DONE}, ${QUEUE_JOB_STATUS.FAILED}) AND finished_at < now() - make_interval(days => ${RETENTION_DAYS}::int)
      RETURNING id`);
    return rows.length;
  }

  // A job whose process died MAXIMUM_CLAIMS times in a row leaves the queue instead of spinning.
  async function maintainIfDue(): Promise<void> {
    if (Date.now() - lastMaintenanceAt < PURGE_INTERVAL_MS) return;
    lastMaintenanceAt = Date.now();
    try {
      await database.execute(sql`
        UPDATE notification_queue_jobs SET status = ${QUEUE_JOB_STATUS.FAILED}, last_error = COALESCE(last_error, 'lease_expired'), finished_at = now(), updated_at = now()
        WHERE status = ${QUEUE_JOB_STATUS.PENDING} AND claims >= ${MAXIMUM_CLAIMS}::int AND locked_until < now()`);
      await purgeFinished();
    } catch (error) {
      logger.error('delivery queue maintenance failed', { error: describeError(error) });
    }
  }

  async function processNext(): Promise<boolean> {
    const row = await claimNext();
    if (!row || !handler) return false;
    try {
      await handler(toJob(row));
      await markDone(row.id);
    } catch (error) {
      logger.warn('delivery job handler failed', { deliveryId: row.delivery_id, claims: row.claims, error: describeError(error) });
      await markFailedAttempt({ row, error });
    }
    return true;
  }

  async function sleepUntilWoken(): Promise<void> {
    await new Promise<void>((resolve) => {
      const timer = setTimeout(done, pollIntervalMs);
      function done(): void { clearTimeout(timer); wakeUps.delete(done); resolve(); }
      wakeUps.add(done);
    });
  }

  // One loop per unit of concurrency, never setInterval: a tick only starts after the previous one ended.
  async function runLoop(): Promise<void> {
    while (isRunning) {
      await maintainIfDue();
      const hasProcessed = await processNext().catch((error: unknown) => {
        logger.error('delivery queue tick failed', { error: describeError(error) });
        return false;
      });
      if (!hasProcessed && isRunning) await sleepUntilWoken();
    }
  }

  return {
    async enqueue({ job, delaySeconds }): Promise<void> {
      await database.execute(sql`
        INSERT INTO notification_queue_jobs (delivery_id, notification_id, company_id, channel, attempt, run_at)
        VALUES (${job.deliveryId}::uuid, ${job.notificationId}::uuid, ${job.companyId}::uuid, ${job.channel}, ${job.attempt}::int, now() + make_interval(secs => ${delaySeconds ?? 0}::double precision))
        ON CONFLICT (delivery_id, attempt) DO NOTHING`);
      if (!delaySeconds) for (const wake of wakeUps) wake();
    },

    async consume(consumer): Promise<void> {
      if (isRunning) throw new Error('delivery queue already has a consumer');
      handler = consumer;
      isRunning = true;
      for (let index = 0; index < concurrency; index += 1) loops.push(runLoop());
    },

    // Stops claiming and waits for running handlers (up to CLOSE_TIMEOUT_MS); an unfinished job keeps its lease and returns to the queue when it expires.
    async close(): Promise<void> {
      isRunning = false;
      for (const wake of wakeUps) wake();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<void>((resolve) => { timer = setTimeout(resolve, CLOSE_TIMEOUT_MS); });
      await Promise.race([Promise.allSettled(loops), timeout]);
      clearTimeout(timer);
      loops.length = 0;
      handler = undefined;
    },

    purgeFinished,
  };
}
