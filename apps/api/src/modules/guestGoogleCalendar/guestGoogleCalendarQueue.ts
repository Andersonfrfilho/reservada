// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq, inArray, sql } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { guestGoogleConnections, guestGoogleEvents, guestGoogleJobs, reservations } from '@/infra/database/schema';
import {
  GOOGLE_BACKOFF_BASE_SECONDS, GOOGLE_BACKOFF_CAP_SECONDS, GOOGLE_CONNECTION_STATUS, GOOGLE_FAILURE, GOOGLE_IDLE_WAIT_MS, GOOGLE_JOB_STATUS, GOOGLE_LEASE_SECONDS, GOOGLE_MAXIMUM_ATTEMPTS, type GoogleFailureCode,
} from '@/modules/googleCalendar/googleCalendar.constant';
import { GoogleCalendarError, type GoogleCalendarPort } from '@/modules/googleCalendar/googleCalendar.port';
import type { Tenant } from '@/modules/tenants/tenants.service';
import { backoffSeconds } from '@/modules/whatsapp/resilience/outboundFailure';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';

import { GUEST_EVENT_LIVE_STATUSES, GUEST_JOB_KIND, type GuestGoogleJobKind } from './guestGoogleCalendar.constant';
import type { GuestGoogleVault } from './guestGoogleVault';
import { GuestGoogleReconciler, type GuestConnectionRow } from './guestGoogleReconciler';

const logger = createLogger('guest-google-calendar');
const RECONCILE_TICK_MS = 60_000;
type ClaimedJob = { readonly id: string; readonly dedupeKey: string; readonly connectionId: string; readonly kind: GuestGoogleJobKind; readonly reservationId: string | null; readonly attempts: number };

export type GuestGoogleWorkerDependencies = {
  readonly database: Database;
  // Undefined = the integration is off: the worker leaves every job where it is (nothing reaches a stand-in Google).
  readonly port: GoogleCalendarPort | undefined;
  readonly vault: GuestGoogleVault;
  readonly loadTenant: (tenantId: string) => Promise<Pick<Tenant, 'id' | 'name' | 'timezone' | 'siteSettings'>>;
  // The company's own switch: a company that turns the feature off loses every connection at the next job.
  readonly isEnabled: (tenantId: string) => Promise<boolean>;
  readonly siteUrl: (path: string) => string;
  // Tells the guest, once, that the Google access must be redone (e-mail of the account).
  readonly notifyReconnect: (params: { readonly tenantId: string; readonly guestAccountId: string; readonly connectionId: string }) => Promise<void>;
  readonly now?: (() => Date) | undefined;
};

// Spec 011: the durable queue of the guest's Google calendar. One job per guest and reservation; each job reconciles what the reservation wants today against what was sent, so a repeat never duplicates.
export class GuestGoogleCalendarWorker {
  private isRunning = false;
  private wakeUp: (() => void) | undefined;
  private lastReconcileCheck = 0;
  private readonly reconciler: GuestGoogleReconciler;

  constructor(private readonly dependencies: GuestGoogleWorkerDependencies) {
    this.reconciler = new GuestGoogleReconciler({ database: dependencies.database, port: () => this.port, loadTenant: dependencies.loadTenant, siteUrl: dependencies.siteUrl, now: () => this.now() });
  }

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
  async enqueue(params: { readonly tenantId: string; readonly connection: Pick<GuestConnectionRow, 'id' | 'guestAccountId'>; readonly kind: GuestGoogleJobKind; readonly reservationId?: string }): Promise<void> {
    const dedupeKey = params.reservationId ? `reservation:${params.reservationId}` : params.kind;
    await this.database.insert(guestGoogleJobs).values({
      tenantId: params.tenantId, connectionId: params.connection.id, guestAccountId: params.connection.guestAccountId, kind: params.kind, reservationId: params.reservationId ?? null, dedupeKey,
    }).onConflictDoNothing();
  }

  // A change in a reservation: the guest it belongs to (if connected) gets a job. Never breaks the booking that caused it; the daily reconcile repairs a miss.
  async enqueueForReservation(params: { readonly tenantId: string; readonly reservationId: string }): Promise<void> {
    try {
      const [row] = await this.database.select({ guestAccountId: reservations.guestAccountId }).from(reservations).where(and(eq(reservations.id, params.reservationId), eq(reservations.tenantId, params.tenantId)));
      if (!row?.guestAccountId) return;
      const [connection] = await this.database.select().from(guestGoogleConnections).where(and(eq(guestGoogleConnections.tenantId, params.tenantId), eq(guestGoogleConnections.guestAccountId, row.guestAccountId), eq(guestGoogleConnections.status, GOOGLE_CONNECTION_STATUS.CONNECTED)));
      if (connection) await this.enqueue({ tenantId: params.tenantId, connection, kind: GUEST_JOB_KIND.RECONCILE, reservationId: params.reservationId });
    } catch (error: unknown) {
      logger.error('guest google calendar change not queued', { reservationId: params.reservationId, error: describeError(error) });
    }
  }

  // Safety net: once a day each connection that has a reservation ahead (or events already sent) reconciles, so a lost trigger heals itself. The rest only moves its clock.
  async enqueueDueReconciles(): Promise<void> {
    const due = await this.database.execute(sql`
      UPDATE guest_google_connections AS connection SET next_reconcile_at = now() + interval '1 day'
      WHERE connection.status = ${GOOGLE_CONNECTION_STATUS.CONNECTED} AND connection.next_reconcile_at <= now()
      RETURNING connection.id, connection.tenant_id AS "tenantId", connection.guest_account_id AS "guestAccountId",
        (EXISTS (SELECT 1 FROM guest_google_events AS event WHERE event.connection_id = connection.id)
         OR EXISTS (SELECT 1 FROM reservations AS reservation WHERE reservation.tenant_id = connection.tenant_id AND reservation.guest_account_id = connection.guest_account_id
           AND reservation.request_type = 'reservation' AND reservation.status IN (${sql.join(GUEST_EVENT_LIVE_STATUSES.map((status) => sql`${status}`), sql`, `)})
           AND coalesce(reservation.check_out, reservation.check_in) >= current_date - 1)) AS "hasWork"`);
    for (const row of due as unknown as readonly { id: string; tenantId: string; guestAccountId: string; hasWork: boolean }[]) {
      if (row.hasWork) await this.enqueue({ tenantId: row.tenantId, connection: { id: row.id, guestAccountId: row.guestAccountId }, kind: GUEST_JOB_KIND.BACKFILL });
    }
  }

  // Leaves Google (best effort: delete the calendar the app made, revoke) and forgets the connection; events and jobs go by cascade.
  async forget(connection: GuestConnectionRow): Promise<void> {
    const { port } = this.dependencies;
    if (port) {
      try {
        const refreshToken = await this.dependencies.vault.open({ tenantId: connection.tenantId, guestAccountId: connection.guestAccountId, sealed: connection.sealedRefreshToken });
        if (connection.calendarId) await port.deleteCalendar({ refreshToken, calendarId: connection.calendarId }).catch((error: unknown) => logger.warn('guest google calendar not deleted', { error: describeError(error) }));
        await port.revoke({ refreshToken }).catch((error: unknown) => logger.warn('guest google grant not revoked', { error: describeError(error) }));
      } catch (error: unknown) {
        logger.warn('guest google token could not be opened', { error: describeError(error) });
      }
    }
    await this.database.delete(guestGoogleConnections).where(eq(guestGoogleConnections.id, connection.id));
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
      UPDATE guest_google_jobs AS job
      SET status = ${GOOGLE_JOB_STATUS.SENDING}, attempts = job.attempts + 1, updated_at = now(), taken_until = now() + make_interval(secs => ${GOOGLE_LEASE_SECONDS})
      WHERE job.id = (
        SELECT candidate.id FROM guest_google_jobs AS candidate
        WHERE (candidate.status = ${GOOGLE_JOB_STATUS.PENDING} AND candidate.next_attempt_at <= now())
           OR (candidate.status = ${GOOGLE_JOB_STATUS.SENDING} AND candidate.taken_until < now())
        ORDER BY candidate.next_attempt_at LIMIT 1
        FOR UPDATE SKIP LOCKED)
      RETURNING job.id, job.connection_id AS "connectionId", job.kind, job.reservation_id AS "reservationId", job.dedupe_key AS "dedupeKey", job.attempts`);
    return rows[0] as ClaimedJob | undefined;
  }

  private async run(job: ClaimedJob): Promise<void> {
    const [connection] = await this.database.select().from(guestGoogleConnections).where(eq(guestGoogleConnections.id, job.connectionId));
    if (!connection) return void (await this.database.delete(guestGoogleJobs).where(eq(guestGoogleJobs.id, job.id)));
    if (!(await this.dependencies.isEnabled(connection.tenantId))) {
      await this.forget(connection);
      logger.info('guest google calendar connection removed: the company turned the feature off', { connectionId: connection.id });
      return;
    }
    if (connection.status === GOOGLE_CONNECTION_STATUS.NEEDS_RECONNECT) return this.fail(job, GOOGLE_FAILURE.AUTH);
    if (job.attempts > GOOGLE_MAXIMUM_ATTEMPTS) return this.fail(job, GOOGLE_FAILURE.EXHAUSTED);
    try {
      await this.execute({ job, connection });
      await this.database.delete(guestGoogleJobs).where(eq(guestGoogleJobs.id, job.id));
      await this.database.update(guestGoogleConnections).set({ lastSyncedAt: this.now(), lastError: null, updatedAt: this.now() }).where(eq(guestGoogleConnections.id, connection.id));
    } catch (error: unknown) {
      logger.warn('guest google calendar job not done', { jobId: job.id, kind: job.kind, attempts: job.attempts, error: describeError(error) });
      await this.handleFailure({ job, connection, error });
    }
  }

  private async handleFailure(params: { readonly job: ClaimedJob; readonly connection: GuestConnectionRow; readonly error: unknown }): Promise<void> {
    const { job, connection, error } = params;
    const code = error instanceof GoogleCalendarError ? error.code : 'temporary';
    if (code === 'auth') return this.markNeedsReconnect({ job, connection });
    if (code === 'calendar_gone') {
      // The calendar is gone for this account: forget it and what was sent; the next run creates a new one and sends everything again.
      await this.database.update(guestGoogleConnections).set({ calendarId: null, updatedAt: this.now() }).where(eq(guestGoogleConnections.id, connection.id));
      await this.database.delete(guestGoogleEvents).where(eq(guestGoogleEvents.connectionId, connection.id));
      await this.enqueue({ tenantId: connection.tenantId, connection, kind: GUEST_JOB_KIND.BACKFILL });
      return this.scheduleRetry(job);
    }
    if (code === 'rejected') return this.fail(job, GOOGLE_FAILURE.REJECTED);
    if (job.attempts < GOOGLE_MAXIMUM_ATTEMPTS) return this.scheduleRetry(job);
    await this.fail(job, GOOGLE_FAILURE.EXHAUSTED);
  }

  // Only the transition connected -> needs_reconnect tells the guest, so a burst of failing jobs sends one e-mail.
  private async markNeedsReconnect(params: { readonly job: ClaimedJob; readonly connection: GuestConnectionRow }): Promise<void> {
    const { job, connection } = params;
    const changed = await this.database.update(guestGoogleConnections).set({ status: GOOGLE_CONNECTION_STATUS.NEEDS_RECONNECT, lastError: GOOGLE_FAILURE.AUTH, updatedAt: this.now() })
      .where(and(eq(guestGoogleConnections.id, connection.id), eq(guestGoogleConnections.status, GOOGLE_CONNECTION_STATUS.CONNECTED))).returning({ id: guestGoogleConnections.id });
    await this.fail(job, GOOGLE_FAILURE.AUTH);
    if (changed.length > 0) await this.dependencies.notifyReconnect({ tenantId: connection.tenantId, guestAccountId: connection.guestAccountId, connectionId: connection.id }).catch((error: unknown) => logger.warn('guest google reconnect notice not sent', { error: describeError(error) }));
  }

  private async execute(params: { readonly job: ClaimedJob; readonly connection: GuestConnectionRow }): Promise<void> {
    const { job, connection } = params;
    const refreshToken = await this.dependencies.vault.open({ tenantId: connection.tenantId, guestAccountId: connection.guestAccountId, sealed: connection.sealedRefreshToken });
    const calendarId = await this.reconciler.ensureCalendar({ connection, refreshToken });
    if (job.kind === GUEST_JOB_KIND.SETUP) return this.enqueue({ tenantId: connection.tenantId, connection, kind: GUEST_JOB_KIND.BACKFILL });
    if (job.kind === GUEST_JOB_KIND.BACKFILL) {
      for (const reservationId of await this.reconciler.reservationsToCheck(connection)) await this.enqueue({ tenantId: connection.tenantId, connection, kind: GUEST_JOB_KIND.RECONCILE, reservationId });
      return;
    }
    if (job.reservationId) await this.reconciler.reconcile({ connection, refreshToken, calendarId, reservationId: job.reservationId });
  }

  private async scheduleRetry(job: ClaimedJob): Promise<void> {
    // A newer pending job for the same target already covers this one (it reads the latest state): putting this back would break the one-pending rule.
    const covered = await this.database.delete(guestGoogleJobs).where(and(eq(guestGoogleJobs.id, job.id), sql`EXISTS (SELECT 1 FROM guest_google_jobs AS twin WHERE twin.connection_id = ${guestGoogleJobs.connectionId} AND twin.dedupe_key = ${guestGoogleJobs.dedupeKey} AND twin.status = 'pending' AND twin.id <> ${guestGoogleJobs.id})`)).returning({ id: guestGoogleJobs.id });
    if (covered.length > 0) return;
    const delay = backoffSeconds({ attempts: job.attempts, baseSeconds: GOOGLE_BACKOFF_BASE_SECONDS, capSeconds: GOOGLE_BACKOFF_CAP_SECONDS });
    await this.database.update(guestGoogleJobs).set({ status: GOOGLE_JOB_STATUS.PENDING, nextAttemptAt: sql`now() + make_interval(secs => ${delay})`, takenUntil: null, lastError: GOOGLE_FAILURE.TEMPORARY, updatedAt: this.now() }).where(eq(guestGoogleJobs.id, job.id));
  }

  private async fail(job: ClaimedJob, code: GoogleFailureCode): Promise<void> {
    await this.database.delete(guestGoogleJobs).where(and(eq(guestGoogleJobs.connectionId, job.connectionId), eq(guestGoogleJobs.dedupeKey, job.dedupeKey), eq(guestGoogleJobs.status, GOOGLE_JOB_STATUS.FAILED)));
    await this.database.update(guestGoogleJobs).set({ status: GOOGLE_JOB_STATUS.FAILED, lastError: code, takenUntil: null, updatedAt: this.now() }).where(eq(guestGoogleJobs.id, job.id));
  }

  private async reconcileTick(): Promise<void> {
    if (!this.dependencies.port || Date.now() - this.lastReconcileCheck < RECONCILE_TICK_MS) return;
    this.lastReconcileCheck = Date.now();
    await this.enqueueDueReconciles().catch((error: unknown) => logger.error('guest google calendar daily reconcile failed', { error: describeError(error) }));
  }

  // The lease of a crashed worker expires on its own; this just waits for work.
  private async loop(): Promise<void> {
    while (this.isRunning) {
      const hasProcessed = await this.processNext().catch((error: unknown) => {
        logger.error('guest google calendar worker tick failed', { error: describeError(error) });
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

export async function resetFailedGuestJobs(params: { readonly database: Database; readonly connectionId: string; readonly jobIds?: readonly string[] }): Promise<number> {
  const scope = and(eq(guestGoogleJobs.connectionId, params.connectionId), eq(guestGoogleJobs.status, GOOGLE_JOB_STATUS.FAILED), ...(params.jobIds ? [inArray(guestGoogleJobs.id, [...params.jobIds])] : []));
  // Failed rows of one target pile up: keep the newest, and drop any whose target already waits again; the waiting one reads the latest state.
  await params.database.delete(guestGoogleJobs).where(and(eq(guestGoogleJobs.connectionId, params.connectionId), eq(guestGoogleJobs.status, GOOGLE_JOB_STATUS.FAILED),
    sql`EXISTS (SELECT 1 FROM guest_google_jobs AS other WHERE other.connection_id = ${guestGoogleJobs.connectionId} AND other.dedupe_key = ${guestGoogleJobs.dedupeKey} AND other.id <> ${guestGoogleJobs.id} AND (other.status = 'pending' OR (other.status = 'failed' AND (other.updated_at, other.id) > (${guestGoogleJobs.updatedAt}, ${guestGoogleJobs.id}))))`));
  const rows = await params.database.update(guestGoogleJobs).set({ status: GOOGLE_JOB_STATUS.PENDING, attempts: 0, nextAttemptAt: sql`now()`, takenUntil: null, lastError: null, updatedAt: new Date() }).where(scope).returning({ id: guestGoogleJobs.id });
  return rows.length;
}
