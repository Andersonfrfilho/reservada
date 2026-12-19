// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, asc, eq, sql } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { guestAccounts, guestGoogleConnections, guestGoogleEvents, guestGoogleJobs } from '@/infra/database/schema';
import { GOOGLE_CONNECTION_STATUS, GOOGLE_FAILED_LIST_LIMIT, GOOGLE_FAILURE_TEXT, GOOGLE_JOB_STATUS, GOOGLE_MAXIMUM_ATTEMPTS, type GoogleFailureCode } from '@/modules/googleCalendar/googleCalendar.constant';
import type { GoogleCalendarPort } from '@/modules/googleCalendar/googleCalendar.port';
import { createGuestGoogleState } from '@/modules/googleCalendar/googleCalendarState';
import { maskEmail } from '@/modules/googleCalendar/googleCalendar.service';
import { AUDIT_ACTION, AUDIT_ACTOR, recordAudit } from '@/modules/staff/shared/audit';
import { isGuestGoogleCalendarEnabled } from '@/modules/tenants/companySwitches';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { NotFoundError } from '@/shared/errors/AppError';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';

import { GUEST_JOB_KIND, GUEST_JOB_LABEL } from './guestGoogleCalendar.constant';
import { resetFailedGuestJobs, type GuestGoogleCalendarWorker } from './guestGoogleCalendarQueue';
import type { GuestGoogleVault } from './guestGoogleVault';

const logger = createLogger('guest-google-calendar');
const CALLBACK_PATH = '/v1/google-calendar/oauth/callback';

export type GuestGoogleCalendarView = {
  readonly isAvailable: true;
  readonly connection: null | { readonly status: string; readonly accountHint: string | null; readonly hasCalendar: boolean; readonly lastSyncedAt: string | null; readonly problem: string | null };
  readonly queue: { readonly pending: number; readonly retrying: number; readonly failed: number; readonly nextAttemptAt: string | null };
  readonly waiting: readonly { readonly id: string; readonly what: string; readonly whatKey: string; readonly attempts: number; readonly maximumAttempts: number; readonly nextAttemptAt: string }[];
  readonly failedJobs: readonly { readonly id: string; readonly what: string; readonly whatKey: string; readonly reason: string; readonly reasonKey: GoogleFailureCode; readonly attempts: number; readonly failedAt: string }[];
};

const EMPTY_QUEUE = { pending: 0, retrying: 0, failed: 0, nextAttemptAt: null } as const;

type Dependencies = {
  readonly database: Database;
  // Undefined = the integration is off in this environment (no credentials): nothing is offered and nothing leaves.
  readonly port: GoogleCalendarPort | undefined;
  readonly vault: GuestGoogleVault;
  readonly worker: GuestGoogleCalendarWorker;
  readonly tenants: Pick<TenantsService, 'getSiteSettings'>;
  readonly panelOrigin: string;
  readonly signingSecret: string;
  readonly now?: (() => Date) | undefined;
};

type Scope = { readonly tenantId: string; readonly guestAccountId: string };

// A guest's own connection to their Google account (spec 011). Every read and write is scoped by company AND guest account, taken from the session, never from the request.
export class GuestGoogleCalendarService {
  constructor(private readonly dependencies: Dependencies) {}

  private get database(): Database {
    return this.dependencies.database;
  }

  private now(): Date {
    return this.dependencies.now?.() ?? new Date();
  }

  get isProviderConfigured(): boolean {
    return this.dependencies.port !== undefined;
  }

  // The provider is configured for the deploy AND the company turned the guest feature on.
  async isAvailable(tenantId: string): Promise<boolean> {
    return this.dependencies.port !== undefined && isGuestGoogleCalendarEnabled(await this.dependencies.tenants.getSiteSettings(tenantId));
  }

  // Lets the site size the card's skeleton for the state it is about to show; never exposes more than a yes/no about the guest's own account.
  async isConnected(scope: Scope): Promise<boolean> {
    return (await this.find(scope)) !== undefined;
  }

  // Off = the same generic 404 as any unknown route: nothing tells a guest the feature exists elsewhere.
  private async requirePort(tenantId: string): Promise<GoogleCalendarPort> {
    const port = this.dependencies.port;
    if (!port || !(await this.isAvailable(tenantId))) throw new NotFoundError('Recurso');
    return port;
  }

  async startConnect(scope: Scope): Promise<{ readonly url: string }> {
    const port = await this.requirePort(scope.tenantId);
    const state = createGuestGoogleState({ secret: this.dependencies.signingSecret, tenantId: scope.tenantId, guestAccountId: scope.guestAccountId, now: this.now().getTime() });
    return { url: port.buildAuthUrl({ state, redirectUri: `${this.dependencies.panelOrigin}${CALLBACK_PATH}` }) };
  }

  // The browser comes back from Google; the route already verified the signed state. Fail-closed: any problem is a plain `false`, never a detail.
  async completeConnect(params: Scope & { readonly code: string | undefined; readonly ip?: string | undefined }): Promise<boolean> {
    const port = this.dependencies.port;
    if (!port || !params.code) return false;
    try {
      if (!(await this.isAvailable(params.tenantId))) return false;
      const [account] = await this.database.select({ id: guestAccounts.id }).from(guestAccounts).where(and(eq(guestAccounts.id, params.guestAccountId), eq(guestAccounts.tenantId, params.tenantId)));
      if (!account) return false;
      const { refreshToken, accountEmail } = await port.exchangeCode({ code: params.code, redirectUri: `${this.dependencies.panelOrigin}${CALLBACK_PATH}` });
      const sealed = await this.dependencies.vault.seal({ tenantId: params.tenantId, guestAccountId: params.guestAccountId, secret: refreshToken });
      const hint = maskEmail(accountEmail);
      const previous = await this.find(params);
      const [connection] = await this.database.insert(guestGoogleConnections).values({ tenantId: params.tenantId, guestAccountId: params.guestAccountId, sealedRefreshToken: sealed, accountHint: hint })
        .onConflictDoUpdate({ target: [guestGoogleConnections.tenantId, guestGoogleConnections.guestAccountId], set: { sealedRefreshToken: sealed, accountHint: hint, status: GOOGLE_CONNECTION_STATUS.CONNECTED, lastError: null, updatedAt: this.now() } }).returning();
      if (!connection) return false;
      // Another Google account cannot reach the old account's calendar, and what was sent there is not in the new one: start the new account clean and let the old grant go.
      if (previous && previous.accountHint !== hint) {
        await this.database.update(guestGoogleConnections).set({ calendarId: null }).where(eq(guestGoogleConnections.id, connection.id));
        await this.database.delete(guestGoogleEvents).where(eq(guestGoogleEvents.connectionId, connection.id));
        await this.revokeQuietly({ ...params, sealed: previous.sealedRefreshToken });
      }
      // Reconnecting hands the failed jobs back to the queue; the setup makes the calendar (if missing) and sends every reservation ahead.
      await resetFailedGuestJobs({ database: this.database, connectionId: connection.id });
      await this.dependencies.worker.enqueue({ tenantId: params.tenantId, connection, kind: GUEST_JOB_KIND.SETUP });
      await recordAudit({ executor: this.database, tenantId: params.tenantId, actorId: params.guestAccountId, actorKind: AUDIT_ACTOR.GUEST, ip: params.ip, action: AUDIT_ACTION.GUEST_GOOGLE_CALENDAR_CONNECTED, targetKind: 'guest_google_connection', targetId: connection.id, metadata: {} });
      return true;
    } catch (error: unknown) {
      logger.warn('guest google calendar connection failed', { error: describeError(error) });
      return false;
    }
  }

  async view(scope: Scope): Promise<GuestGoogleCalendarView> {
    await this.requirePort(scope.tenantId);
    const connection = await this.find(scope);
    if (!connection) return { isAvailable: true, connection: null, queue: EMPTY_QUEUE, waiting: [], failedJobs: [] };
    const jobs = eq(guestGoogleJobs.connectionId, connection.id);
    const [counts, waiting, failed] = await Promise.all([
      this.database.select({
        pending: sql<number>`count(*) FILTER (WHERE ${guestGoogleJobs.status} IN ('pending', 'sending') AND ${guestGoogleJobs.attempts} = 0)::int`,
        retrying: sql<number>`count(*) FILTER (WHERE ${guestGoogleJobs.status} = 'pending' AND ${guestGoogleJobs.attempts} > 0)::int`,
        failed: sql<number>`count(*) FILTER (WHERE ${guestGoogleJobs.status} = 'failed')::int`,
        next: sql<Date | null>`min(${guestGoogleJobs.nextAttemptAt}) FILTER (WHERE ${guestGoogleJobs.status} = 'pending')`,
      }).from(guestGoogleJobs).where(jobs),
      this.database.select().from(guestGoogleJobs).where(and(jobs, eq(guestGoogleJobs.status, GOOGLE_JOB_STATUS.PENDING), sql`${guestGoogleJobs.attempts} > 0`)).orderBy(asc(guestGoogleJobs.nextAttemptAt)).limit(GOOGLE_FAILED_LIST_LIMIT),
      this.database.select().from(guestGoogleJobs).where(and(jobs, eq(guestGoogleJobs.status, GOOGLE_JOB_STATUS.FAILED))).orderBy(asc(guestGoogleJobs.updatedAt)).limit(GOOGLE_FAILED_LIST_LIMIT),
    ]);
    const summary = counts[0];
    const labelOf = (job: typeof guestGoogleJobs.$inferSelect): string => GUEST_JOB_LABEL[job.kind] ?? 'Envio';
    const whatKeyOf = (job: typeof guestGoogleJobs.$inferSelect): string => (job.kind in GUEST_JOB_LABEL ? job.kind : 'other');
    // Stable key the site translates; the pt-BR text stays as the fallback for any other client.
    const reasonKeyOf = (job: typeof guestGoogleJobs.$inferSelect): GoogleFailureCode => {
      const code = job.lastError as GoogleFailureCode | null;
      return code !== null && code in GOOGLE_FAILURE_TEXT ? code : 'rejected';
    };
    return {
      isAvailable: true,
      connection: {
        status: connection.status, accountHint: connection.accountHint, hasCalendar: connection.calendarId !== null, lastSyncedAt: connection.lastSyncedAt?.toISOString() ?? null,
        problem: connection.status === GOOGLE_CONNECTION_STATUS.NEEDS_RECONNECT ? GOOGLE_FAILURE_TEXT.auth : null,
      },
      queue: { pending: summary?.pending ?? 0, retrying: summary?.retrying ?? 0, failed: summary?.failed ?? 0, nextAttemptAt: summary?.next ? new Date(summary.next).toISOString() : null },
      waiting: waiting.map((job) => ({ id: job.id, what: labelOf(job), whatKey: whatKeyOf(job), attempts: job.attempts, maximumAttempts: GOOGLE_MAXIMUM_ATTEMPTS, nextAttemptAt: job.nextAttemptAt.toISOString() })),
      failedJobs: failed.map((job) => ({ id: job.id, what: labelOf(job), whatKey: whatKeyOf(job), reason: GOOGLE_FAILURE_TEXT[reasonKeyOf(job)], reasonKey: reasonKeyOf(job), attempts: job.attempts, failedAt: job.updatedAt.toISOString() })),
    };
  }

  // The guest's button: failed jobs go back to the queue (all, or one) and a full reconcile runs; audited with ids only, and the derived event ids keep it from duplicating.
  async reprocess(params: Scope & { readonly jobId?: string | undefined; readonly ip?: string | undefined }): Promise<{ readonly retried: number }> {
    await this.requirePort(params.tenantId);
    const connection = await this.find(params);
    if (!connection) throw new NotFoundError('Conexão com o Google Agenda');
    const retried = await resetFailedGuestJobs({ database: this.database, connectionId: connection.id, ...(params.jobId ? { jobIds: [params.jobId] } : {}) });
    if (params.jobId && retried === 0) throw new NotFoundError('Envio');
    if (!params.jobId) await this.dependencies.worker.enqueue({ tenantId: params.tenantId, connection, kind: GUEST_JOB_KIND.BACKFILL });
    await recordAudit({ executor: this.database, tenantId: params.tenantId, actorId: params.guestAccountId, actorKind: AUDIT_ACTOR.GUEST, ip: params.ip, action: AUDIT_ACTION.GUEST_GOOGLE_CALENDAR_REPROCESSED, targetKind: 'guest_google_connection', targetId: connection.id, metadata: { retried, scope: params.jobId ? 'item' : 'all' } });
    return { retried };
  }

  // Deletes the calendar the app made, revokes the grant and removes every row (events and jobs go by cascade). A Google that fails to answer never keeps the guest connected: the rows go regardless.
  async disconnect(params: Scope & { readonly ip?: string | undefined }): Promise<void> {
    await this.requirePort(params.tenantId);
    await this.forget(params);
  }

  // Same cleanup without the availability check: used when the guest asks to erase the account or the company turns the feature off.
  async forget(params: Scope & { readonly ip?: string | undefined }): Promise<void> {
    const connection = await this.find(params);
    if (!connection) return;
    await this.dependencies.worker.forget(connection);
    await recordAudit({ executor: this.database, tenantId: params.tenantId, actorId: params.guestAccountId, actorKind: AUDIT_ACTOR.GUEST, ip: params.ip, action: AUDIT_ACTION.GUEST_GOOGLE_CALENDAR_DISCONNECTED, targetKind: 'guest_google_connection', targetId: connection.id, metadata: { hadCalendar: connection.calendarId !== null } });
  }

  // The company turned the feature off: every guest connection of it goes (revoked, calendar deleted, rows removed).
  async forgetAllOfCompany(tenantId: string): Promise<number> {
    const rows = await this.database.select().from(guestGoogleConnections).where(eq(guestGoogleConnections.tenantId, tenantId));
    for (const connection of rows) await this.forget({ tenantId, guestAccountId: connection.guestAccountId });
    return rows.length;
  }

  private async revokeQuietly(params: Scope & { readonly sealed: string }): Promise<void> {
    try {
      const refreshToken = await this.dependencies.vault.open(params);
      await this.dependencies.port?.revoke({ refreshToken });
    } catch (error: unknown) {
      logger.warn('previous guest google grant not revoked', { error: describeError(error) });
    }
  }

  private async find(scope: Scope): Promise<typeof guestGoogleConnections.$inferSelect | undefined> {
    const [row] = await this.database.select().from(guestGoogleConnections).where(and(eq(guestGoogleConnections.tenantId, scope.tenantId), eq(guestGoogleConnections.guestAccountId, scope.guestAccountId)));
    return row;
  }
}
