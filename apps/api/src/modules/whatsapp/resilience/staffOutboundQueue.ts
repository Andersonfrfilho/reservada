// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { randomUUID } from 'node:crypto';

import { messages, sessions, type MetaWhatsAppModule, type SessionRow } from '@adatechnology/meta-whatsapp-module';
import { and, asc, eq, ne, sql } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { reservations, whatsappOutboundJobs } from '@/infra/database/schema';
import { PANEL_LINK, STAFF_NOTIFICATION_CATEGORY } from '@/modules/notification/staffNotification.constant';
import type { NotifyStaff } from '@/modules/notification/staffNotifier';
import { AUDIT_ACTION, recordAudit } from '@/modules/staff/shared/audit';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';

import { backoffSeconds, classifySendError } from './outboundFailure';
import type { OutboundJobRecord } from './outboundView';
import {
  GUEST_TEMPLATE_FAILED_NOTICE_MESSAGE, GUEST_TEMPLATE_FAILED_NOTICE_TITLE, OUTBOUND_BACKOFF_BASE_SECONDS, OUTBOUND_BACKOFF_CAP_SECONDS, OUTBOUND_FAILED_NOTICE_MESSAGE,
  OUTBOUND_FAILED_NOTICE_TITLE, OUTBOUND_FAILURE, OUTBOUND_IDLE_WAIT_MS, OUTBOUND_KIND, OUTBOUND_LEASE_SECONDS, OUTBOUND_MAXIMUM_ATTEMPTS, OUTBOUND_STATUS, OUTBOUND_VIEW_LIMIT, type OutboundFailureCode,
} from './staffOutbound.constant';

const logger = createLogger('whatsapp.outbound');

export type StaffOutboundQueueDependencies = {
  readonly database: Database;
  // The module is built after the services that hold this queue.
  readonly getModule: () => MetaWhatsAppModule | undefined;
  readonly notifyStaff: NotifyStaff;
};

export type EnqueueStaffReplyParams = {
  readonly tenantId: string;
  readonly session: SessionRow;
  readonly actorId: string;
  readonly body: string;
  // Chosen by the client for each reply: the same key never sends twice.
  readonly idempotencyKey?: string | undefined;
};

// Sends the approved template a job refers to; the app wires it after the conversations service exists. Throws when the send fails (classified for retry).
export type GuestTemplateSender = (job: { readonly tenantId: string; readonly reservationId: string; readonly templateName: string }) => Promise<void>;

export type EnqueueGuestTemplateParams = {
  readonly tenantId: string;
  readonly reservationId: string;
  readonly templateName: string;
  // The same key never sends twice.
  readonly idempotencyKey: string;
};

type ClaimedJob = {
  readonly id: string; readonly tenantId: string; readonly sessionId: string | null; readonly actorId: string | null; readonly kind: string;
  readonly reservationId: string | null; readonly templateName: string | null; readonly body: string; readonly attempts: number;
};

const COLUMNS = {
  id: whatsappOutboundJobs.id, sessionId: whatsappOutboundJobs.sessionId, actorId: whatsappOutboundJobs.actorId, body: whatsappOutboundJobs.body, status: whatsappOutboundJobs.status,
  attempts: whatsappOutboundJobs.attempts, runAt: whatsappOutboundJobs.runAt, takenUntil: whatsappOutboundJobs.takenUntil,
  failureCode: whatsappOutboundJobs.failureCode, messageId: whatsappOutboundJobs.messageId, createdAt: whatsappOutboundJobs.createdAt,
};

// Panel replies as durable jobs: persisted before the send, retried with backoff by the worker, visible to the team while they wait.
export class StaffOutboundQueue {
  guestTemplateSender: GuestTemplateSender | undefined;
  private isRunning = false;
  private wakeUp: (() => void) | undefined;

  constructor(private readonly dependencies: StaffOutboundQueueDependencies) {}

  private get database(): Database {
    return this.dependencies.database;
  }

  async enqueue(params: EnqueueStaffReplyParams): Promise<{ readonly job: OutboundJobRecord; readonly isNew: boolean; readonly sessionId: string | null }> {
    const key = params.idempotencyKey ?? randomUUID();
    const inserted = await this.database.insert(whatsappOutboundJobs).values({
      tenantId: params.tenantId, sessionId: params.session.id, actorId: params.actorId, idempotencyKey: key, body: params.body,
    }).onConflictDoNothing().returning(COLUMNS);
    const created = inserted[0];
    if (created) return { job: created, isNew: true, sessionId: created.sessionId };
    const [existing] = await this.database.select({ ...COLUMNS }).from(whatsappOutboundJobs)
      .where(and(eq(whatsappOutboundJobs.tenantId, params.tenantId), eq(whatsappOutboundJobs.idempotencyKey, key)));
    if (!existing) throw new Error('outbound job vanished');
    return { job: existing, isNew: false, sessionId: existing.sessionId };
  }

  // Only references go in the row; the reservation is read when the job runs.
  async enqueueGuestTemplate(params: EnqueueGuestTemplateParams): Promise<{ readonly jobId: string; readonly isNew: boolean }> {
    const inserted = await this.database.insert(whatsappOutboundJobs).values({
      tenantId: params.tenantId, kind: OUTBOUND_KIND.TEMPLATE, reservationId: params.reservationId, templateName: params.templateName, idempotencyKey: params.idempotencyKey, body: '',
    }).onConflictDoNothing().returning({ id: whatsappOutboundJobs.id });
    const created = inserted[0];
    if (created) {
      this.wakeUp?.();
      return { jobId: created.id, isNew: true };
    }
    const [existing] = await this.database.select({ id: whatsappOutboundJobs.id }).from(whatsappOutboundJobs)
      .where(and(eq(whatsappOutboundJobs.tenantId, params.tenantId), eq(whatsappOutboundJobs.idempotencyKey, params.idempotencyKey)));
    if (!existing) throw new Error('outbound job vanished');
    return { jobId: existing.id, isNew: false };
  }

  async findJob(params: { readonly tenantId: string; readonly jobId: string }): Promise<OutboundJobRecord | undefined> {
    const [job] = await this.database.select({ ...COLUMNS }).from(whatsappOutboundJobs)
      .where(and(eq(whatsappOutboundJobs.tenantId, params.tenantId), eq(whatsappOutboundJobs.id, params.jobId)));
    return job;
  }

  // Not delivered yet (waiting, sending, retrying or failed); delivered ones are already in the transcript.
  listUndelivered(params: { readonly tenantId: string; readonly sessionId: string }): Promise<OutboundJobRecord[]> {
    return this.database.select({ ...COLUMNS }).from(whatsappOutboundJobs)
      .where(and(eq(whatsappOutboundJobs.tenantId, params.tenantId), eq(whatsappOutboundJobs.sessionId, params.sessionId), ne(whatsappOutboundJobs.status, OUTBOUND_STATUS.SENT)))
      .orderBy(asc(whatsappOutboundJobs.createdAt)).limit(OUTBOUND_VIEW_LIMIT);
  }

  // The staff pressed "Reenviar": a failed job goes back to the start of the line (the caller already checked the window and the actor).
  async requeueFailed(params: { readonly tenantId: string; readonly jobId: string; readonly actorId: string; readonly ip?: string | undefined }): Promise<boolean> {
    const rows = await this.database.update(whatsappOutboundJobs)
      .set({ status: OUTBOUND_STATUS.PENDING, attempts: 0, runAt: sql`now()`, takenUntil: null, failureCode: null, finishedAt: null })
      .where(and(eq(whatsappOutboundJobs.tenantId, params.tenantId), eq(whatsappOutboundJobs.id, params.jobId), eq(whatsappOutboundJobs.status, OUTBOUND_STATUS.FAILED)))
      .returning({ sessionId: whatsappOutboundJobs.sessionId });
    const requeued = rows[0];
    if (!requeued) return false;
    await recordAudit({
      executor: this.database, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip, action: AUDIT_ACTION.CONVERSATION_MESSAGE_RESENT,
      targetKind: 'conversation', targetId: requeued.sessionId ?? params.jobId, metadata: { jobId: params.jobId },
    });
    return true;
  }

  // Tries one job right now (the panel request path); false when it is not due or another instance holds it.
  async attemptNow(jobId: string): Promise<boolean> {
    const claimed = await this.claim(jobId);
    if (!claimed) return false;
    await this.run(claimed);
    return true;
  }

  async processNext(): Promise<boolean> {
    const claimed = await this.claim(undefined);
    if (!claimed) return false;
    await this.run(claimed);
    return true;
  }

  async drain(): Promise<void> {
    while (await this.processNext()) {
      // keeps going until no job is due
    }
  }

  start(): void {
    if (this.isRunning) return;
    this.isRunning = true;
    void this.loop();
  }

  stop(): void {
    this.isRunning = false;
    this.wakeUp?.();
  }

  // Per conversation the oldest pending job goes first, so replies reach the customer in the order they were written.
  private async claim(jobId: string | undefined): Promise<ClaimedJob | undefined> {
    const rows = await this.database.execute(sql`
      UPDATE whatsapp_outbound_jobs AS job
      SET taken_until = now() + make_interval(secs => ${OUTBOUND_LEASE_SECONDS})
      WHERE job.id = (
        SELECT candidate.id FROM whatsapp_outbound_jobs AS candidate
        WHERE candidate.status = ${OUTBOUND_STATUS.PENDING} AND candidate.run_at <= now()
          AND (candidate.taken_until IS NULL OR candidate.taken_until < now())
          AND (${jobId ?? null}::uuid IS NULL OR candidate.id = ${jobId ?? null}::uuid)
          AND NOT EXISTS (
            SELECT 1 FROM whatsapp_outbound_jobs AS older
            WHERE older.session_id = candidate.session_id AND older.status = ${OUTBOUND_STATUS.PENDING} AND older.created_at < candidate.created_at)
        ORDER BY candidate.run_at LIMIT 1
        FOR UPDATE SKIP LOCKED)
      RETURNING job.id, job.tenant_id AS "tenantId", job.session_id AS "sessionId", job.actor_id AS "actorId", job.kind, job.reservation_id AS "reservationId",
        job.template_name AS "templateName", job.body, job.attempts`);
    return rows[0] as ClaimedJob | undefined;
  }

  private async run(job: ClaimedJob): Promise<void> {
    if (job.kind === OUTBOUND_KIND.TEMPLATE) return this.runTemplate(job);
    const [session] = job.sessionId ? await this.database.select().from(sessions).where(and(eq(sessions.companyId, job.tenantId), eq(sessions.id, job.sessionId))) : [];
    if (!session) return this.fail({ job, code: OUTBOUND_FAILURE.SESSION_MISSING });
    try {
      const module = this.dependencies.getModule();
      if (!module) throw new Error('whatsapp module not ready');
      const row = await module.conversations.send.sendText({
        companyId: job.tenantId, whatsappNumber: session.whatsappNumber, body: job.body, sender: 'agent', ...(job.actorId ? { agentUserId: job.actorId } : {}), startState: 'start',
      });
      await this.database.update(whatsappOutboundJobs)
        .set({ status: OUTBOUND_STATUS.SENT, messageId: row?.id ?? null, takenUntil: null, finishedAt: sql`now()` }).where(eq(whatsappOutboundJobs.id, job.id));
    } catch (error: unknown) {
      logger.warn('staff reply not sent', { attempts: job.attempts + 1, error: describeError(error) });
      const failure = classifySendError(error);
      if (failure.isTemporary && job.attempts + 1 < OUTBOUND_MAXIMUM_ATTEMPTS) return this.scheduleRetry(job);
      await this.fail({ job, code: failure.code });
    }
  }

  private async runTemplate(job: ClaimedJob): Promise<void> {
    const { guestTemplateSender } = this;
    if (!job.reservationId || !job.templateName || !guestTemplateSender) return this.fail({ job, code: OUTBOUND_FAILURE.REJECTED });
    try {
      await guestTemplateSender({ tenantId: job.tenantId, reservationId: job.reservationId, templateName: job.templateName });
      await this.database.update(whatsappOutboundJobs)
        .set({ status: OUTBOUND_STATUS.SENT, takenUntil: null, finishedAt: sql`now()` }).where(eq(whatsappOutboundJobs.id, job.id));
    } catch (error: unknown) {
      logger.warn('guest template not sent', { attempts: job.attempts + 1, error: describeError(error) });
      const failure = classifySendError(error);
      if (failure.isTemporary && job.attempts + 1 < OUTBOUND_MAXIMUM_ATTEMPTS) return this.scheduleRetry(job);
      await this.fail({ job, code: failure.code });
    }
  }

  private async scheduleRetry(job: { readonly id: string; readonly attempts: number }): Promise<void> {
    const delay = backoffSeconds({ attempts: job.attempts + 1, baseSeconds: OUTBOUND_BACKOFF_BASE_SECONDS, capSeconds: OUTBOUND_BACKOFF_CAP_SECONDS });
    await this.database.update(whatsappOutboundJobs)
      .set({ attempts: sql`${whatsappOutboundJobs.attempts} + 1`, runAt: sql`now() + make_interval(secs => ${delay})`, takenUntil: null })
      .where(eq(whatsappOutboundJobs.id, job.id));
  }

  private async fail(params: { readonly job: ClaimedJob; readonly code: OutboundFailureCode }): Promise<void> {
    const { job, code } = params;
    await this.database.update(whatsappOutboundJobs)
      .set({ status: OUTBOUND_STATUS.FAILED, attempts: job.attempts + 1, failureCode: code, takenUntil: null, finishedAt: sql`now()` }).where(eq(whatsappOutboundJobs.id, job.id));
    const dedupeKey = `outbound-failed:${job.id}:${job.attempts + 1}`;
    if (job.kind !== OUTBOUND_KIND.TEMPLATE) {
      if (!job.sessionId) return;
      await this.dependencies.notifyStaff({
        tenantId: job.tenantId, category: STAFF_NOTIFICATION_CATEGORY.CONTINGENCY, title: OUTBOUND_FAILED_NOTICE_TITLE, message: OUTBOUND_FAILED_NOTICE_MESSAGE,
        link: PANEL_LINK.CONVERSATION(job.sessionId), dedupeKey,
      });
      return;
    }
    const [reservation] = job.reservationId ? await this.database.select({ code: reservations.code }).from(reservations).where(eq(reservations.id, job.reservationId)) : [];
    await this.dependencies.notifyStaff({
      tenantId: job.tenantId, category: STAFF_NOTIFICATION_CATEGORY.CONTINGENCY, title: GUEST_TEMPLATE_FAILED_NOTICE_TITLE, message: GUEST_TEMPLATE_FAILED_NOTICE_MESSAGE,
      link: reservation ? PANEL_LINK.RESERVATION(reservation.code) : '/reservas', dedupeKey,
    });
  }

  private async loop(): Promise<void> {
    while (this.isRunning) {
      const hasProcessed = await this.processNext().catch((error: unknown) => {
        logger.error('outbound worker tick failed', { error: describeError(error) });
        return false;
      });
      if (!hasProcessed) await new Promise<void>((resolve) => {
        this.wakeUp = resolve;
        setTimeout(resolve, OUTBOUND_IDLE_WAIT_MS);
      });
    }
  }
}

// The transcript row of a delivered reply.
export async function findDeliveredMessage(params: { readonly database: Database; readonly messageId: string }) {
  const [row] = await params.database.select().from(messages).where(eq(messages.id, params.messageId));
  return row;
}
