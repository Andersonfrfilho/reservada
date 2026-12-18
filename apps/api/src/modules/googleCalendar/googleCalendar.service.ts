// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, asc, eq, sql } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { googleCalendarConnections, googleCalendarEvents, googleCalendarJobs } from '@/infra/database/schema';
import { AUDIT_ACTION, recordAudit } from '@/modules/staff/shared/audit';
import { createMediaToken, readMediaToken } from '@/modules/whatsapp/mediaUrlSigner';
import { NotFoundError } from '@/shared/errors/AppError';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';

import {
  GOOGLE_CALENDAR_KIND_LABEL, GOOGLE_CALENDAR_KINDS, GOOGLE_CONNECTION_STATUS, GOOGLE_FAILED_LIST_LIMIT, GOOGLE_FAILURE_TEXT, GOOGLE_JOB_KIND, GOOGLE_JOB_STATUS, GOOGLE_MAXIMUM_ATTEMPTS,
  GOOGLE_STATE_CONTEXT, GOOGLE_STATE_LIFETIME_MS, type GoogleCalendarKind, type GoogleFailureCode,
} from './googleCalendar.constant';
import type { GoogleCalendarPort } from './googleCalendar.port';
import { resetFailedJobs, type GoogleCalendarWorker } from './googleCalendarQueue';
import type { GoogleCalendarVault } from './googleCalendarVault';

const logger = createLogger('google-calendar');
const CALLBACK_PATH = '/v1/google-calendar/oauth/callback';
const JOB_LABEL: Readonly<Record<string, string>> = { setup: 'Criar a agenda', backfill: 'Conferir tudo o que está à frente', reservation: 'Reserva', order: 'Pedido de pratos', visit: 'Visita' };

export type GoogleCalendarView = {
  readonly isAvailable: boolean;
  readonly kindOptions: readonly { readonly kind: GoogleCalendarKind; readonly label: string }[];
  readonly connection: null | {
    readonly status: string; readonly accountHint: string | null; readonly hasCalendar: boolean; readonly kinds: readonly string[]; readonly lastSyncedAt: string | null; readonly problem: string | null;
  };
  readonly queue: { readonly pending: number; readonly retrying: number; readonly failed: number; readonly nextAttemptAt: string | null };
  readonly waiting: readonly { readonly id: string; readonly what: string; readonly attempts: number; readonly maximumAttempts: number; readonly nextAttemptAt: string }[];
  readonly failedJobs: readonly { readonly id: string; readonly what: string; readonly reason: string; readonly attempts: number; readonly failedAt: string }[];
};

type Dependencies = {
  readonly database: Database;
  // Undefined = the integration is off in this environment (no credentials): nothing is offered and nothing leaves.
  readonly port: GoogleCalendarPort | undefined;
  readonly vault: GoogleCalendarVault;
  readonly worker: GoogleCalendarWorker;
  readonly isEligible: (params: { readonly tenantId: string; readonly userId: string }) => Promise<boolean>;
  readonly panelOrigin: string;
  readonly signingSecret: string;
  readonly now?: (() => Date) | undefined;
};

export function maskEmail(email: string | undefined): string | null {
  const [name, domain] = (email ?? '').split('@');
  return name && domain ? `${name.slice(0, 1)}***@${domain}` : null;
}

// Own connection of a staff member to their Google account (spec 010): OAuth from the panel, sealed token, kinds on/off, status and reprocess.
export class GoogleCalendarService {
  constructor(private readonly dependencies: Dependencies) {}

  get isAvailable(): boolean {
    return this.dependencies.port !== undefined;
  }

  get redirectUri(): string {
    return `${this.dependencies.panelOrigin}${CALLBACK_PATH}`;
  }

  private get database(): Database {
    return this.dependencies.database;
  }

  private now(): Date {
    return this.dependencies.now?.() ?? new Date();
  }

  private requirePort(): GoogleCalendarPort {
    if (!this.dependencies.port) throw new NotFoundError('Google Agenda');
    return this.dependencies.port;
  }

  startConnect(params: { readonly tenantId: string; readonly userId: string }): { readonly url: string } {
    const state = createMediaToken({ secret: this.dependencies.signingSecret, context: GOOGLE_STATE_CONTEXT, claims: { key: `${params.tenantId}:${params.userId}`, disposition: 'inline', expiresAt: this.now().getTime() + GOOGLE_STATE_LIFETIME_MS } });
    return { url: this.requirePort().buildAuthUrl({ state, redirectUri: this.redirectUri }) };
  }

  // The browser comes back from Google: the signed state says who asked. Fail-closed; every problem ends in the same "erro" page, never a detail.
  async completeConnect(params: { readonly code: string | undefined; readonly state: string | undefined }): Promise<boolean> {
    const port = this.dependencies.port;
    const claims = params.state ? readMediaToken({ secret: this.dependencies.signingSecret, context: GOOGLE_STATE_CONTEXT, token: params.state, now: this.now().getTime() }) : undefined;
    const [tenantId, userId] = claims?.key.split(':') ?? [];
    if (!port || !params.code || !tenantId || !userId) return false;
    try {
      if (!(await this.dependencies.isEligible({ tenantId, userId }))) return false;
      const { refreshToken, accountEmail } = await port.exchangeCode({ code: params.code, redirectUri: this.redirectUri });
      const sealed = await this.dependencies.vault.seal({ tenantId, userId, secret: refreshToken });
      const hint = maskEmail(accountEmail);
      const previous = await this.find({ tenantId, userId });
      const [connection] = await this.database.insert(googleCalendarConnections).values({ tenantId, userId, sealedRefreshToken: sealed, accountHint: hint, kinds: [...GOOGLE_CALENDAR_KINDS] })
        .onConflictDoUpdate({ target: [googleCalendarConnections.tenantId, googleCalendarConnections.userId], set: { sealedRefreshToken: sealed, accountHint: hint, status: GOOGLE_CONNECTION_STATUS.CONNECTED, lastError: null, updatedAt: this.now() } }).returning();
      if (!connection) return false;
      // Another Google account cannot reach the old account's calendar, and what was sent there is not in the new one: start the new account clean.
      if (previous && previous.accountHint !== hint) {
        await this.database.update(googleCalendarConnections).set({ calendarId: null }).where(eq(googleCalendarConnections.id, connection.id));
        await this.database.delete(googleCalendarEvents).where(eq(googleCalendarEvents.connectionId, connection.id));
      }
      await this.dependencies.worker.enqueue({ tenantId, connectionId: connection.id, kind: GOOGLE_JOB_KIND.SETUP });
      await resetFailedJobs({ database: this.database, connectionId: connection.id });
      await recordAudit({ executor: this.database, tenantId, actorId: userId, action: AUDIT_ACTION.GOOGLE_CALENDAR_CONNECTED, targetKind: 'google_calendar_connection', targetId: connection.id, metadata: {} });
      return true;
    } catch (error: unknown) {
      logger.warn('google calendar connection failed', { error: describeError(error) });
      return false;
    }
  }

  async view(params: { readonly tenantId: string; readonly userId: string }): Promise<GoogleCalendarView> {
    const kindOptions = GOOGLE_CALENDAR_KINDS.map((kind) => ({ kind, label: GOOGLE_CALENDAR_KIND_LABEL[kind] }));
    const connection = await this.find(params);
    if (!connection) return { isAvailable: this.isAvailable, kindOptions, connection: null, queue: { pending: 0, retrying: 0, failed: 0, nextAttemptAt: null }, waiting: [], failedJobs: [] };
    const scope = eq(googleCalendarJobs.connectionId, connection.id);
    const [counts, waiting, failed] = await Promise.all([
      this.database.select({
        pending: sql<number>`count(*) FILTER (WHERE ${googleCalendarJobs.status} IN ('pending', 'sending') AND ${googleCalendarJobs.attempts} = 0)::int`,
        retrying: sql<number>`count(*) FILTER (WHERE ${googleCalendarJobs.status} = 'pending' AND ${googleCalendarJobs.attempts} > 0)::int`,
        failed: sql<number>`count(*) FILTER (WHERE ${googleCalendarJobs.status} = 'failed')::int`,
        next: sql<Date | null>`min(${googleCalendarJobs.nextAttemptAt}) FILTER (WHERE ${googleCalendarJobs.status} = 'pending')`,
      }).from(googleCalendarJobs).where(scope),
      this.database.select().from(googleCalendarJobs).where(and(scope, eq(googleCalendarJobs.status, GOOGLE_JOB_STATUS.PENDING), sql`${googleCalendarJobs.attempts} > 0`)).orderBy(asc(googleCalendarJobs.nextAttemptAt)).limit(GOOGLE_FAILED_LIST_LIMIT),
      this.database.select().from(googleCalendarJobs).where(and(scope, eq(googleCalendarJobs.status, GOOGLE_JOB_STATUS.FAILED))).orderBy(asc(googleCalendarJobs.updatedAt)).limit(GOOGLE_FAILED_LIST_LIMIT),
    ]);
    const summary = counts[0];
    const labelOf = (job: typeof googleCalendarJobs.$inferSelect): string => JOB_LABEL[job.entityType ?? job.kind] ?? 'Envio';
    return {
      isAvailable: this.isAvailable, kindOptions,
      connection: {
        status: connection.status, accountHint: connection.accountHint, hasCalendar: connection.calendarId !== null, kinds: connection.kinds, lastSyncedAt: connection.lastSyncedAt?.toISOString() ?? null,
        problem: connection.status === GOOGLE_CONNECTION_STATUS.NEEDS_RECONNECT ? GOOGLE_FAILURE_TEXT.auth : null,
      },
      queue: { pending: summary?.pending ?? 0, retrying: summary?.retrying ?? 0, failed: summary?.failed ?? 0, nextAttemptAt: summary?.next ? new Date(summary.next).toISOString() : null },
      waiting: waiting.map((job) => ({ id: job.id, what: labelOf(job), attempts: job.attempts, maximumAttempts: GOOGLE_MAXIMUM_ATTEMPTS, nextAttemptAt: job.nextAttemptAt.toISOString() })),
      failedJobs: failed.map((job) => ({ id: job.id, what: labelOf(job), reason: GOOGLE_FAILURE_TEXT[(job.lastError as GoogleFailureCode | null) ?? 'rejected'] ?? GOOGLE_FAILURE_TEXT.rejected, attempts: job.attempts, failedAt: job.updatedAt.toISOString() })),
    };
  }

  // Turns kinds on or off; a full reconcile adds the new ones and removes the events of the ones turned off.
  async setKinds(params: { readonly tenantId: string; readonly userId: string; readonly kinds: readonly GoogleCalendarKind[]; readonly ip: string | undefined }): Promise<void> {
    const connection = await this.require(params);
    const kinds = GOOGLE_CALENDAR_KINDS.filter((kind) => params.kinds.includes(kind));
    await this.database.update(googleCalendarConnections).set({ kinds: [...kinds], updatedAt: this.now() }).where(eq(googleCalendarConnections.id, connection.id));
    await this.dependencies.worker.enqueue({ tenantId: params.tenantId, connectionId: connection.id, kind: GOOGLE_JOB_KIND.BACKFILL });
    await recordAudit({ executor: this.database, tenantId: params.tenantId, actorId: params.userId, ip: params.ip, action: AUDIT_ACTION.GOOGLE_CALENDAR_KINDS_CHANGED, targetKind: 'google_calendar_connection', targetId: connection.id, metadata: { kinds } });
  }

  // The team's button: failed jobs go back to the queue (all, or one) and a full reconcile runs; auditable, and the idempotent ids keep it from duplicating.
  async reprocess(params: { readonly tenantId: string; readonly userId: string; readonly jobId?: string; readonly ip: string | undefined }): Promise<{ readonly retried: number }> {
    const connection = await this.require(params);
    const retried = await resetFailedJobs({ database: this.database, connectionId: connection.id, ...(params.jobId ? { jobIds: [params.jobId] } : {}) });
    if (params.jobId && retried === 0) throw new NotFoundError('Envio');
    if (!params.jobId) await this.dependencies.worker.enqueue({ tenantId: params.tenantId, connectionId: connection.id, kind: GOOGLE_JOB_KIND.BACKFILL });
    await recordAudit({ executor: this.database, tenantId: params.tenantId, actorId: params.userId, ip: params.ip, action: AUDIT_ACTION.GOOGLE_CALENDAR_REPROCESSED, targetKind: 'google_calendar_connection', targetId: connection.id, metadata: { retried, scope: params.jobId ? 'item' : 'all' } });
    return { retried };
  }

  async disconnect(params: { readonly tenantId: string; readonly userId: string; readonly removeCalendar: boolean; readonly ip: string | undefined }): Promise<void> {
    const connection = await this.find(params);
    if (!connection) return;
    await this.dependencies.worker.forget({ connection, removeCalendar: params.removeCalendar });
    await recordAudit({ executor: this.database, tenantId: params.tenantId, actorId: params.userId, ip: params.ip, action: AUDIT_ACTION.GOOGLE_CALENDAR_DISCONNECTED, targetKind: 'google_calendar_connection', targetId: connection.id, metadata: { removedCalendar: params.removeCalendar } });
  }

  private async find(params: { readonly tenantId: string; readonly userId: string }): Promise<typeof googleCalendarConnections.$inferSelect | undefined> {
    const [row] = await this.database.select().from(googleCalendarConnections).where(and(eq(googleCalendarConnections.tenantId, params.tenantId), eq(googleCalendarConnections.userId, params.userId)));
    return row;
  }

  private async require(params: { readonly tenantId: string; readonly userId: string }): Promise<typeof googleCalendarConnections.$inferSelect> {
    const row = await this.find(params);
    if (!row) throw new NotFoundError('Conexão com o Google Agenda');
    return row;
  }
}
