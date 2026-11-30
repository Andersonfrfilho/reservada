// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { InboundDispatchJob, InboundDispatchQueueInterface } from '@adatechnology/meta-whatsapp-module';
import { sql } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';

import { purgeExpiredNonces } from './postgresNonceStore';

const logger = createLogger('whatsapp.inbound-worker');
export const INBOUND_MAXIMUM_ATTEMPTS = 8;
const MAXIMUM_ATTEMPTS = INBOUND_MAXIMUM_ATTEMPTS;
const LEASE_SECONDS = 120;
const IDLE_WAIT_MS = 1_000;
const MAINTENANCE_INTERVAL_MS = 60 * 60 * 1_000;
const EXHAUSTED_JOB_RETENTION_DAYS = 7;
const EXPIRED_CLAIM_TOKEN_RETENTION_DAYS = 30;

export function conversationKeyOf(params: { readonly companyId: string; readonly whatsappNumber: string }): string {
  return `${params.companyId}:${params.whatsappNumber}`;
}

function jobConversationKey(job: InboundDispatchJob): string {
  const whatsappNumber = job.kind === 'message' ? job.message.from : job.whatsappNumber;
  return conversationKeyOf({ companyId: job.companyId, whatsappNumber });
}

// Host side of the module's inbound queue without Redis (docs/postgres-only.md).
export function createPostgresInboundQueue(database: Database): InboundDispatchQueueInterface {
  return {
    async enqueue(job, options) {
      await database.execute(sql`
        INSERT INTO whatsapp_inbound_jobs (job_id, conversation_key, payload)
        VALUES (${options.jobId}, ${jobConversationKey(job)}, ${JSON.stringify(job)}::jsonb)
        ON CONFLICT (job_id) DO NOTHING`);
    },
  };
}

type ClaimedJob = { readonly job_id: string; readonly payload: InboundDispatchJob; readonly attempts: number; readonly claims: number; readonly first_taken_at: string };

async function claimNextJob(database: Database): Promise<ClaimedJob | undefined> {
  const rows = await database.execute(sql`
    UPDATE whatsapp_inbound_jobs AS job
    SET taken_until = now() + make_interval(secs => ${LEASE_SECONDS}), claims = job.claims + 1, first_taken_at = COALESCE(job.first_taken_at, now())
    WHERE job.job_id = (
      SELECT candidate.job_id FROM whatsapp_inbound_jobs AS candidate
      WHERE candidate.run_at <= now()
        AND candidate.attempts < ${MAXIMUM_ATTEMPTS}
        AND (candidate.taken_until IS NULL OR candidate.taken_until < now())
        AND NOT EXISTS (
          SELECT 1 FROM whatsapp_inbound_jobs AS older
          WHERE older.conversation_key = candidate.conversation_key
            AND older.created_at < candidate.created_at
            AND older.attempts < ${MAXIMUM_ATTEMPTS}
        )
      ORDER BY candidate.run_at
      LIMIT 1
      FOR UPDATE SKIP LOCKED
    )
    RETURNING job.job_id, job.payload, job.attempts, job.claims, job.first_taken_at::text AS first_taken_at`);
  return rows[0] as ClaimedJob | undefined;
}

export type InboundWorkerParams = {
  readonly database: Database;
  readonly process: (job: InboundDispatchJob) => Promise<void>;
  // Runs when a job gave up: the customer's message stays unanswered, so the caller replies and calls the team.
  readonly onExhausted?: ((job: InboundDispatchJob) => Promise<void>) | undefined;
  // True when the reply to this customer message already went out since `since` (an earlier run of the same job).
  readonly hasReplied?: ((params: { readonly job: InboundDispatchJob; readonly since: string }) => Promise<boolean>) | undefined;
};

// One loop (never setInterval): a tick only starts after the previous one ended.
export class InboundWorker {
  private isRunning = false;
  private lastMaintenanceAt = 0;
  private wakeUp: (() => void) | undefined;

  constructor(private readonly params: InboundWorkerParams) {}

  async processNext(): Promise<boolean> {
    const row = await claimNextJob(this.params.database);
    if (!row) return false;
    if (await this.wasAlreadyReplied(row)) {
      logger.warn('inbound job already replied by an earlier run, skipped', { kind: row.payload.kind, claims: row.claims });
      await this.params.database.execute(sql`DELETE FROM whatsapp_inbound_jobs WHERE job_id = ${row.job_id}`);
      return true;
    }
    try {
      await this.params.process(row.payload);
      await this.params.database.execute(sql`DELETE FROM whatsapp_inbound_jobs WHERE job_id = ${row.job_id}`);
    } catch (error) {
      const attempts = row.attempts + 1;
      logger.error('inbound job failed', { attempts, error: describeError(error) });
      // The contact's message stays unanswered from here on: this is the line an alert should catch.
      if (attempts >= MAXIMUM_ATTEMPTS) logger.error('inbound job exhausted its attempts', { kind: row.payload.kind, attempts });
      if (attempts >= MAXIMUM_ATTEMPTS) await this.notifyExhausted(row.payload);
      await this.params.database.execute(sql`
        UPDATE whatsapp_inbound_jobs
        SET attempts = attempts + 1, taken_until = NULL,
            run_at = now() + make_interval(secs => ${3 * 2 ** row.attempts}),
            last_error = ${error instanceof Error ? error.name : 'unknown error'}
        WHERE job_id = ${row.job_id}`);
    }
    return true;
  }

  // The job died after sending (worker killed before the delete) and is back: the customer must not get the same answer twice.
  private async wasAlreadyReplied(row: ClaimedJob): Promise<boolean> {
    if (row.claims <= 1 || row.payload.kind !== 'message' || !this.params.hasReplied) return false;
    return this.params.hasReplied({ job: row.payload, since: row.first_taken_at }).catch(() => false);
  }

  private async notifyExhausted(job: InboundDispatchJob): Promise<void> {
    await this.params.onExhausted?.(job).catch((error: unknown) => logger.error('exhausted job follow-up failed', { error: describeError(error) }));
  }

  // Expired anti-replay nonces, claim links expired for a month, and jobs that gave up more than a week ago; neither is read again.
  async runMaintenance(): Promise<void> {
    await purgeExpiredNonces(this.params.database);
    await this.params.database.execute(sql`
      DELETE FROM whatsapp_inbound_jobs
      WHERE attempts >= ${MAXIMUM_ATTEMPTS} AND created_at < now() - make_interval(days => ${EXHAUSTED_JOB_RETENTION_DAYS})`);
    await this.params.database.execute(sql`
      DELETE FROM reservation_claim_tokens WHERE expires_at < now() - make_interval(days => ${EXPIRED_CLAIM_TOKEN_RETENTION_DAYS})`);
  }

  async drain(): Promise<void> {
    while (await this.processNext()) {
      // keeps going until no job is ready
    }
  }

  start(): void {
    if (this.isRunning) return;
    this.isRunning = true;
    void this.loop();
  }

  stop(): void {
    this.isRunning = false;
    this.wake();
  }

  wake(): void {
    this.wakeUp?.();
  }

  // First tick after boot runs it, then once per interval; a failure is logged and retried at the next interval.
  private async maintainIfDue(): Promise<void> {
    if (Date.now() - this.lastMaintenanceAt < MAINTENANCE_INTERVAL_MS) return;
    this.lastMaintenanceAt = Date.now();
    await this.runMaintenance().catch((error: unknown) => logger.error('inbound worker maintenance failed', { error: describeError(error) }));
  }

  private async loop(): Promise<void> {
    while (this.isRunning) {
      await this.maintainIfDue();
      const hasProcessed = await this.processNext().catch((error: unknown) => {
        logger.error('inbound worker tick failed', { error: describeError(error) });
        return false;
      });
      if (!hasProcessed) await new Promise<void>((resolve) => {
        this.wakeUp = resolve;
        setTimeout(resolve, IDLE_WAIT_MS);
      });
    }
  }
}
