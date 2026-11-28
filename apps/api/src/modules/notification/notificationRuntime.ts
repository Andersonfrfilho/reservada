// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createNotificationSchedules, createNotificationWorker, type NotificationModule, type NotificationWorker } from '@adatechnology/notification-module';
import type { QueuePort } from '@adatechnology/notification-contracts';
import { sql } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';

import { DELIVERY_RETRY_ATTEMPTS, QUEUE_JOB_STATUS } from './deliveryQueue.constant';

const logger = createLogger('notification-runtime');
const MINUTE_MILLISECONDS = 60_000;
const STUCK_DELIVERY_SCHEDULE = 'notification:requeue-stuck';
const STUCK_AFTER_MINUTES = 10;
const STUCK_GIVE_UP_HOURS = 24;

// Interval per schedule the module publishes (it only describes them as cron); a schedule missing here is not run.
const SCHEDULE_INTERVAL_MILLISECONDS: Readonly<Record<string, number>> = {
  'notification:dispatch-due': MINUTE_MILLISECONDS,
  'notification:purge-expired': 24 * 60 * MINUTE_MILLISECONDS,
  [STUCK_DELIVERY_SCHEDULE]: 5 * MINUTE_MILLISECONDS,
};

export type NotificationRuntime = { readonly start: () => void; readonly stop: () => Promise<void>; readonly runScheduleOnce: (name: string) => Promise<boolean> };

type Schedule = { readonly name: string; readonly run: () => Promise<void> };

// A delivery still `queued` with no pending job lost it (the process died between the insert and the enqueue, or the handler hit a database failure): put it back.
async function requeueStuckDeliveries(database: Database): Promise<void> {
  await database.execute(sql`
    INSERT INTO notification_queue_jobs (delivery_id, notification_id, company_id, channel, attempt)
    SELECT d.id, d.notification_id, d.company_id, d.channel, d.attempt FROM notification.deliveries d
    WHERE d.status = 'queued' AND d.attempt < ${DELIVERY_RETRY_ATTEMPTS}
      AND d.updated_at < now() - make_interval(mins => ${STUCK_AFTER_MINUTES}) AND d.created_at > now() - make_interval(hours => ${STUCK_GIVE_UP_HOURS})
      AND NOT EXISTS (SELECT 1 FROM notification_queue_jobs j WHERE j.delivery_id = d.id AND j.status = ${QUEUE_JOB_STATUS.PENDING})
    ON CONFLICT (delivery_id, attempt) DO UPDATE
      SET status = ${QUEUE_JOB_STATUS.PENDING}, claims = 0, run_at = now(), locked_until = NULL, finished_at = NULL, updated_at = now()
      WHERE notification_queue_jobs.status <> ${QUEUE_JOB_STATUS.PENDING}`);
}

// One instance runs each schedule at a time: the transaction-scoped advisory lock is held for the run and released on commit or crash.
async function runWithAdvisoryLock(params: { readonly database: Database; readonly name: string; readonly run: () => Promise<void> }): Promise<boolean> {
  return params.database.transaction(async (transaction) => {
    const [lock] = await transaction.execute(sql`SELECT pg_try_advisory_xact_lock(hashtextextended(${`notification-schedule:${params.name}`}, 0)) AS acquired`);
    if (!lock?.['acquired']) return false;
    await params.run();
    return true;
  });
}

// Sends what the queue holds and runs the module's schedules (due, expired purge) plus the stuck-delivery sweep; start once per process, stop on shutdown.
export function createNotificationRuntime(params: { readonly database: Database; readonly module: NotificationModule; readonly queue: QueuePort }): NotificationRuntime {
  const { database } = params;
  const worker: NotificationWorker = createNotificationWorker({ module: params.module, queue: params.queue, logger: { debug: () => undefined, info: () => undefined, warn: (message) => logger.warn(message), error: (message) => logger.error(message) } });
  const schedules: Schedule[] = [
    ...createNotificationSchedules(params.module).map((schedule) => ({ name: schedule.name, run: () => schedule.run() })),
    { name: STUCK_DELIVERY_SCHEDULE, run: () => requeueStuckDeliveries(database) },
  ].filter((schedule) => schedule.name in SCHEDULE_INTERVAL_MILLISECONDS);
  const timers: ReturnType<typeof setTimeout>[] = [];
  let isRunning = false;

  async function runScheduleOnce(name: string): Promise<boolean> {
    const schedule = schedules.find((candidate) => candidate.name === name);
    if (!schedule) return false;
    return runWithAdvisoryLock({ database, name, run: schedule.run });
  }

  // One loop per schedule, never setInterval: the next run is only scheduled after the previous one ended.
  function scheduleLoop(schedule: Schedule): void {
    const tick = async (): Promise<void> => {
      if (!isRunning) return;
      await runScheduleOnce(schedule.name).catch((error: unknown) => logger.error('notification schedule failed', { schedule: schedule.name, error: describeError(error) }));
      if (!isRunning) return;
      const timer = setTimeout(() => void tick(), SCHEDULE_INTERVAL_MILLISECONDS[schedule.name]);
      timer.unref();
      timers.push(timer);
    };
    const first = setTimeout(() => void tick(), 0);
    first.unref();
    timers.push(first);
  }

  return {
    start(): void {
      if (isRunning) return;
      isRunning = true;
      void worker.start();
      for (const schedule of schedules) scheduleLoop(schedule);
    },
    async stop(): Promise<void> {
      isRunning = false;
      for (const timer of timers.splice(0)) clearTimeout(timer);
      await worker.stop();
    },
    runScheduleOnce,
  };
}
