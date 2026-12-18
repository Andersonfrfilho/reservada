// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq, inArray, sql } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { googleCalendarConnections, googleCalendarEvents, googleCalendarJobs } from '@/infra/database/schema';
import { PANEL_LINK, STAFF_NOTIFICATION_CATEGORY } from '@/modules/notification/staffNotification.constant';
import type { NotifyStaff } from '@/modules/notification/staffNotifier';
import type { Tenant } from '@/modules/tenants/tenants.service';
import { backoffSeconds } from '@/modules/whatsapp/resilience/outboundFailure';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';

import {
  GOOGLE_BACKOFF_BASE_SECONDS, GOOGLE_BACKOFF_CAP_SECONDS, GOOGLE_CALENDAR_NAME_PREFIX, GOOGLE_CONNECTION_STATUS, GOOGLE_FAILURE, GOOGLE_IDLE_WAIT_MS, GOOGLE_JOB_KIND,
  GOOGLE_JOB_STATUS, GOOGLE_LEASE_SECONDS, GOOGLE_MAXIMUM_ATTEMPTS, type GoogleEntityType, type GoogleFailureCode, type GoogleJobKind,
} from './googleCalendar.constant';
import { GoogleCalendarError, type GoogleCalendarPort } from './googleCalendar.port';
import { listUpcomingEntities, loadDesiredEvents, type EntityRef } from './googleCalendarEntities';
import { contentHashOf, googleEventId } from './googleCalendarEvents';
import type { GoogleCalendarVault } from './googleCalendarVault';

const logger = createLogger('google-calendar');
const FAILED_NOTICE_TITLE = 'Google Agenda não sincronizou';
const FAILED_NOTICE_MESSAGE = 'Algo da sua agenda do Google não foi enviado. Abra Meu perfil para ver o motivo e reprocessar.';

type ConnectionRow = typeof googleCalendarConnections.$inferSelect;
type ClaimedJob = { readonly id: string; readonly dedupeKey?: string; readonly tenantId: string; readonly connectionId: string; readonly kind: GoogleJobKind; readonly entityType: GoogleEntityType | null; readonly entityId: string | null; readonly attempts: number };

export type GoogleCalendarWorkerDependencies = {
  readonly database: Database;
  // Undefined = the integration is off: the worker leaves every job where it is (nothing reaches a stand-in Google).
  readonly port: GoogleCalendarPort | undefined;
  readonly vault: GoogleCalendarVault;
  readonly loadTenant: (tenantId: string) => Promise<Pick<Tenant, 'name' | 'timezone'>>;
  readonly notifyStaff: NotifyStaff;
  // Is this person still active staff with the permission that opens reservations? A person who left or lost it stops receiving company data.
  readonly isEligible: (params: { readonly tenantId: string; readonly userId: string }) => Promise<boolean>;
  readonly panelOrigin: string;
  readonly now?: (() => Date) | undefined;
};

// Spec 010: the durable queue of the Google calendar sync. One job per person and entity; each job reconciles what the entity wants today against what was sent, so a repeat never duplicates.
export class GoogleCalendarWorker {
  private isRunning = false;
  private wakeUp: (() => void) | undefined;

  constructor(private readonly dependencies: GoogleCalendarWorkerDependencies) {}

  private get database(): Database {
    return this.dependencies.database;
  }

  private get port(): GoogleCalendarPort {
    if (!this.dependencies.port) throw new GoogleCalendarError('rejected', 'google integration is off');
    return this.dependencies.port;
  }

  private now(): Date {
    return this.dependencies.now?.() ?? new Date();
  }

  // Coalesced: a pending job for the same target already reads the latest state when it runs.
  async enqueue(params: { readonly tenantId: string; readonly connectionId: string; readonly kind: GoogleJobKind; readonly entity?: EntityRef }): Promise<void> {
    const dedupeKey = params.entity ? `${params.entity.entityType}:${params.entity.entityId}` : params.kind;
    await this.database.insert(googleCalendarJobs).values({
      tenantId: params.tenantId, connectionId: params.connectionId, kind: params.kind, entityType: params.entity?.entityType ?? null, entityId: params.entity?.entityId ?? null, dedupeKey,
    }).onConflictDoNothing();
  }

  // A change in a reservation, order or visit: every connected person of the company gets a job.
  async enqueueForTenant(params: { readonly tenantId: string } & EntityRef): Promise<void> {
    try {
      const connections = await this.database.select({ id: googleCalendarConnections.id }).from(googleCalendarConnections)
        .where(and(eq(googleCalendarConnections.tenantId, params.tenantId), eq(googleCalendarConnections.status, GOOGLE_CONNECTION_STATUS.CONNECTED)));
      for (const connection of connections) await this.enqueue({ tenantId: params.tenantId, connectionId: connection.id, kind: GOOGLE_JOB_KIND.ENTITY, entity: params });
    } catch (error: unknown) {
      // Never breaks the booking that caused it; the daily reconcile repairs the miss.
      logger.error('google calendar change not queued', { entityType: params.entityType, entityId: params.entityId, error: describeError(error) });
    }
  }

  // Safety net: once a day each connection reconciles everything ahead, so a lost trigger (crash after commit, integration switched off for a while) heals itself.
  async enqueueDueReconciles(): Promise<void> {
    const due = await this.database.update(googleCalendarConnections).set({ nextReconcileAt: sql`now() + interval '1 day'` })
      .where(and(eq(googleCalendarConnections.status, GOOGLE_CONNECTION_STATUS.CONNECTED), sql`${googleCalendarConnections.nextReconcileAt} <= now()`)).returning({ id: googleCalendarConnections.id, tenantId: googleCalendarConnections.tenantId });
    for (const connection of due) await this.enqueue({ tenantId: connection.tenantId, connectionId: connection.id, kind: GOOGLE_JOB_KIND.BACKFILL });
  }

  // Leaves Google (best effort: revoke, optionally delete the calendar) and forgets the connection with its events and jobs.
  async forget(params: { readonly connection: ConnectionRow; readonly removeCalendar: boolean }): Promise<void> {
    const { connection } = params;
    const refreshToken = await this.dependencies.vault.open({ tenantId: connection.tenantId, userId: connection.userId, sealed: connection.sealedRefreshToken }).catch(() => undefined);
    if (refreshToken && this.dependencies.port) {
      if (params.removeCalendar && connection.calendarId) await this.dependencies.port.deleteCalendar({ refreshToken, calendarId: connection.calendarId }).catch((error: unknown) => logger.warn('google calendar not removed', { error: describeError(error) }));
      await this.dependencies.port.revoke({ refreshToken }).catch((error: unknown) => logger.warn('google token not revoked', { error: describeError(error) }));
    }
    await this.database.delete(googleCalendarConnections).where(eq(googleCalendarConnections.id, connection.id));
  }

  async processNext(): Promise<boolean> {
    if (!this.dependencies.port) return false;
    const job = await this.claim();
    if (!job) return false;
    await this.run(job);
    return true;
  }

  async drain(): Promise<void> {
    while (await this.processNext()) {
      // until nothing is due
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

  // Every claim counts as an attempt: a job that crashes its worker still runs out of tries. An expired lease puts the job back in line.
  private async claim(): Promise<ClaimedJob | undefined> {
    const rows = await this.database.execute(sql`
      UPDATE google_calendar_jobs AS job
      SET status = ${GOOGLE_JOB_STATUS.SENDING}, attempts = job.attempts + 1, updated_at = now(), taken_until = now() + make_interval(secs => ${GOOGLE_LEASE_SECONDS})
      WHERE job.id = (
        SELECT candidate.id FROM google_calendar_jobs AS candidate
        WHERE (candidate.status = ${GOOGLE_JOB_STATUS.PENDING} AND candidate.next_attempt_at <= now())
           OR (candidate.status = ${GOOGLE_JOB_STATUS.SENDING} AND candidate.taken_until < now())
        ORDER BY candidate.next_attempt_at LIMIT 1
        FOR UPDATE SKIP LOCKED)
      RETURNING job.id, job.tenant_id AS "tenantId", job.connection_id AS "connectionId", job.kind, job.entity_type AS "entityType", job.entity_id AS "entityId", job.dedupe_key AS "dedupeKey", job.attempts`);
    return rows[0] as ClaimedJob | undefined;
  }

  private async run(job: ClaimedJob): Promise<void> {
    const [connection] = await this.database.select().from(googleCalendarConnections).where(eq(googleCalendarConnections.id, job.connectionId));
    if (!connection) return void (await this.database.delete(googleCalendarJobs).where(eq(googleCalendarJobs.id, job.id)));
    if (!(await this.dependencies.isEligible({ tenantId: connection.tenantId, userId: connection.userId }))) {
      await this.forget({ connection, removeCalendar: false });
      logger.info('google calendar connection removed: person is no longer eligible', { connectionId: connection.id });
      return;
    }
    if (connection.status === GOOGLE_CONNECTION_STATUS.NEEDS_RECONNECT) return this.fail({ job, connection, code: GOOGLE_FAILURE.AUTH, shouldNotify: false });
    if (job.attempts > GOOGLE_MAXIMUM_ATTEMPTS) return this.fail({ job, connection, code: GOOGLE_FAILURE.EXHAUSTED, shouldNotify: true });
    try {
      await this.execute({ job, connection });
      await this.database.delete(googleCalendarJobs).where(eq(googleCalendarJobs.id, job.id));
      await this.database.update(googleCalendarConnections).set({ lastSyncedAt: this.now(), lastError: null, updatedAt: this.now() }).where(eq(googleCalendarConnections.id, connection.id));
    } catch (error: unknown) {
      logger.warn('google calendar job not done', { jobId: job.id, kind: job.kind, attempts: job.attempts, error: describeError(error) });
      if (error instanceof GoogleCalendarError && error.code === 'auth') {
        await this.database.update(googleCalendarConnections).set({ status: GOOGLE_CONNECTION_STATUS.NEEDS_RECONNECT, lastError: GOOGLE_FAILURE.AUTH, updatedAt: this.now() }).where(eq(googleCalendarConnections.id, connection.id));
        return this.fail({ job, connection, code: GOOGLE_FAILURE.AUTH, shouldNotify: true, noticeKey: `google-reconnect:${connection.id}:${this.now().toISOString().slice(0, 10)}` });
      }
      if (error instanceof GoogleCalendarError && error.code === 'calendar_gone') {
        // The calendar is gone for this account: forget it and what was sent, and try again (the next run creates a new one).
        await this.database.update(googleCalendarConnections).set({ calendarId: null, updatedAt: this.now() }).where(eq(googleCalendarConnections.id, connection.id));
        await this.database.delete(googleCalendarEvents).where(eq(googleCalendarEvents.connectionId, connection.id));
        await this.enqueue({ tenantId: connection.tenantId, connectionId: connection.id, kind: GOOGLE_JOB_KIND.BACKFILL });
        return this.scheduleRetry(job);
      }
      if (error instanceof GoogleCalendarError && error.code === 'rejected') return this.fail({ job, connection, code: GOOGLE_FAILURE.REJECTED, shouldNotify: true });
      if (job.attempts < GOOGLE_MAXIMUM_ATTEMPTS) return this.scheduleRetry(job);
      await this.fail({ job, connection, code: GOOGLE_FAILURE.EXHAUSTED, shouldNotify: true });
    }
  }

  private async execute(params: { readonly job: ClaimedJob; readonly connection: ConnectionRow }): Promise<void> {
    const { job, connection } = params;
    const refreshToken = await this.dependencies.vault.open({ tenantId: connection.tenantId, userId: connection.userId, sealed: connection.sealedRefreshToken });
    const calendarId = await this.ensureCalendar({ connection, refreshToken });
    if (job.kind === GOOGLE_JOB_KIND.SETUP) return this.enqueue({ tenantId: connection.tenantId, connectionId: connection.id, kind: GOOGLE_JOB_KIND.BACKFILL });
    if (job.kind === GOOGLE_JOB_KIND.BACKFILL) return this.backfill(connection);
    if (!job.entityType || !job.entityId) return;
    await this.reconcile({ connection, refreshToken, calendarId, entity: { entityType: job.entityType, entityId: job.entityId } });
  }

  // The dedicated calendar is created once; two workers racing leave one calendar (the loser deletes its own).
  private async ensureCalendar(params: { readonly connection: ConnectionRow; readonly refreshToken: string }): Promise<string> {
    const { connection, refreshToken } = params;
    if (connection.calendarId) return connection.calendarId;
    const tenant = await this.dependencies.loadTenant(connection.tenantId);
    const created = await this.port.createCalendar({ refreshToken, name: `${GOOGLE_CALENDAR_NAME_PREFIX}${tenant.name}`, timeZone: tenant.timezone });
    const [saved] = await this.database.update(googleCalendarConnections).set({ calendarId: created.calendarId, updatedAt: this.now() })
      .where(and(eq(googleCalendarConnections.id, connection.id), sql`${googleCalendarConnections.calendarId} IS NULL`)).returning({ calendarId: googleCalendarConnections.calendarId });
    if (saved) return created.calendarId;
    await this.port.deleteCalendar({ refreshToken, calendarId: created.calendarId }).catch(() => undefined);
    const [current] = await this.database.select({ calendarId: googleCalendarConnections.calendarId }).from(googleCalendarConnections).where(eq(googleCalendarConnections.id, connection.id));
    return current?.calendarId ?? created.calendarId;
  }

  private async backfill(connection: ConnectionRow): Promise<void> {
    const tenant = await this.dependencies.loadTenant(connection.tenantId);
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: tenant.timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(this.now());
    const upcoming = await listUpcomingEntities({ database: this.database, tenantId: connection.tenantId, today });
    const known = await this.database.selectDistinct({ entityType: googleCalendarEvents.entityType, entityId: googleCalendarEvents.entityId }).from(googleCalendarEvents).where(eq(googleCalendarEvents.connectionId, connection.id));
    const all = new Map<string, EntityRef>();
    for (const entity of [...upcoming, ...known.map((row) => ({ entityType: row.entityType as GoogleEntityType, entityId: row.entityId }))]) all.set(`${entity.entityType}:${entity.entityId}`, entity);
    for (const entity of all.values()) await this.enqueue({ tenantId: connection.tenantId, connectionId: connection.id, kind: GOOGLE_JOB_KIND.ENTITY, entity });
  }

  // Create, update or delete so the calendar matches what the entity wants for this person's kinds. Same hash = no call.
  private async reconcile(params: { readonly connection: ConnectionRow; readonly refreshToken: string; readonly calendarId: string; readonly entity: EntityRef }): Promise<void> {
    const { connection, refreshToken, calendarId, entity } = params;
    const tenant = await this.dependencies.loadTenant(connection.tenantId);
    const desired = (await loadDesiredEvents({ database: this.database, tenantId: connection.tenantId, timeZone: tenant.timezone, panelOrigin: this.dependencies.panelOrigin, ...entity })).filter((event) => connection.kinds.includes(event.kind));
    const existing = await this.database.select().from(googleCalendarEvents).where(and(eq(googleCalendarEvents.connectionId, connection.id), eq(googleCalendarEvents.entityId, entity.entityId)));
    const previous = new Map(existing.map((row) => [row.eventKey, row.contentHash]));
    for (const event of desired) {
      const hash = contentHashOf(event);
      if (previous.get(event.key) === hash) continue;
      await this.port.upsertEvent({ refreshToken, calendarId, eventId: googleEventId({ connectionId: connection.id, key: event.key, entityId: entity.entityId }), event: { summary: event.summary, description: event.description, start: event.start, end: event.end } });
      await this.database.insert(googleCalendarEvents).values({ connectionId: connection.id, entityType: entity.entityType, entityId: entity.entityId, eventKey: event.key, contentHash: hash })
        .onConflictDoUpdate({ target: [googleCalendarEvents.connectionId, googleCalendarEvents.entityId, googleCalendarEvents.eventKey], set: { contentHash: hash, updatedAt: this.now() } });
    }
    const wanted = new Set(desired.map((event) => event.key));
    const gone = existing.filter((row) => !wanted.has(row.eventKey));
    for (const row of gone) {
      await this.port.deleteEvent({ refreshToken, calendarId, eventId: googleEventId({ connectionId: connection.id, key: row.eventKey, entityId: entity.entityId }) });
      await this.database.delete(googleCalendarEvents).where(and(eq(googleCalendarEvents.connectionId, connection.id), eq(googleCalendarEvents.entityId, entity.entityId), eq(googleCalendarEvents.eventKey, row.eventKey)));
    }
  }

  private async scheduleRetry(job: ClaimedJob): Promise<void> {
    // A newer pending job for the same target already covers this one (it reads the latest state): putting this back would break the one-pending rule.
    const covered = await this.database.delete(googleCalendarJobs).where(and(eq(googleCalendarJobs.id, job.id), sql`EXISTS (SELECT 1 FROM google_calendar_jobs AS twin WHERE twin.connection_id = ${googleCalendarJobs.connectionId} AND twin.dedupe_key = ${googleCalendarJobs.dedupeKey} AND twin.status = 'pending' AND twin.id <> ${googleCalendarJobs.id})`)).returning({ id: googleCalendarJobs.id });
    if (covered.length > 0) return;
    const delay = backoffSeconds({ attempts: job.attempts, baseSeconds: GOOGLE_BACKOFF_BASE_SECONDS, capSeconds: GOOGLE_BACKOFF_CAP_SECONDS });
    await this.database.update(googleCalendarJobs).set({ status: GOOGLE_JOB_STATUS.PENDING, nextAttemptAt: sql`now() + make_interval(secs => ${delay})`, takenUntil: null, lastError: GOOGLE_FAILURE.TEMPORARY, updatedAt: this.now() }).where(eq(googleCalendarJobs.id, job.id));
  }

  private async fail(params: { readonly job: ClaimedJob; readonly connection: ConnectionRow; readonly code: GoogleFailureCode; readonly shouldNotify: boolean; readonly noticeKey?: string }): Promise<void> {
    const { job, connection, code } = params;
    await this.database.delete(googleCalendarJobs).where(and(eq(googleCalendarJobs.connectionId, connection.id), eq(googleCalendarJobs.dedupeKey, job.dedupeKey ?? ''), eq(googleCalendarJobs.status, GOOGLE_JOB_STATUS.FAILED)));
    await this.database.update(googleCalendarJobs).set({ status: GOOGLE_JOB_STATUS.FAILED, lastError: code, takenUntil: null, updatedAt: this.now() }).where(eq(googleCalendarJobs.id, job.id));
    if (!params.shouldNotify) return;
    await this.dependencies.notifyStaff({
      tenantId: connection.tenantId, recipientUserId: connection.userId, category: STAFF_NOTIFICATION_CATEGORY.RESERVATION, title: FAILED_NOTICE_TITLE, message: FAILED_NOTICE_MESSAGE,
      link: PANEL_LINK.PROFILE, dedupeKey: params.noticeKey ?? `google-failed:${job.id}`,
    }).catch(() => undefined);
  }

  private lastReconcileCheck = 0;

  private async reconcileTick(): Promise<void> {
    if (!this.dependencies.port || Date.now() - this.lastReconcileCheck < 60_000) return;
    this.lastReconcileCheck = Date.now();
    await this.enqueueDueReconciles().catch((error: unknown) => logger.error('google calendar daily reconcile failed', { error: describeError(error) }));
  }

  // The lease of a crashed worker expires on its own; this just waits for work.
  private async loop(): Promise<void> {
    while (this.isRunning) {
      const hasProcessed = await this.processNext().catch((error: unknown) => {
        logger.error('google calendar worker tick failed', { error: describeError(error) });
        return false;
      });
      if (!hasProcessed) await this.reconcileTick();
      if (!hasProcessed) await new Promise<void>((resolve) => {
        this.wakeUp = resolve;
        setTimeout(resolve, GOOGLE_IDLE_WAIT_MS);
      });
    }
  }
}

export async function resetFailedJobs(params: { readonly database: Database; readonly connectionId: string; readonly jobIds?: readonly string[] }): Promise<number> {
  const scope = and(eq(googleCalendarJobs.connectionId, params.connectionId), eq(googleCalendarJobs.status, GOOGLE_JOB_STATUS.FAILED), ...(params.jobIds ? [inArray(googleCalendarJobs.id, [...params.jobIds])] : []));
  // Failed rows of one target pile up (the one-pending rule does not cover them): keep the newest, and drop any whose target already waits again; the waiting one reads the latest state.
  await params.database.delete(googleCalendarJobs).where(and(eq(googleCalendarJobs.connectionId, params.connectionId), eq(googleCalendarJobs.status, GOOGLE_JOB_STATUS.FAILED),
    sql`EXISTS (SELECT 1 FROM google_calendar_jobs AS other WHERE other.connection_id = ${googleCalendarJobs.connectionId} AND other.dedupe_key = ${googleCalendarJobs.dedupeKey} AND other.id <> ${googleCalendarJobs.id} AND (other.status = 'pending' OR (other.status = 'failed' AND (other.updated_at, other.id) > (${googleCalendarJobs.updatedAt}, ${googleCalendarJobs.id}))))`));
  const rows = await params.database.update(googleCalendarJobs).set({ status: GOOGLE_JOB_STATUS.PENDING, attempts: 0, nextAttemptAt: sql`now()`, takenUntil: null, lastError: null, updatedAt: new Date() })
    .where(scope).returning({ id: googleCalendarJobs.id });
  return rows.length;
}
