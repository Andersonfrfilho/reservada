// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ChargeModule } from '@adatechnology/payment-module';
import { WEBHOOK_EVENT_STATUS, paymentWebhookEvents } from '@adatechnology/payment-module';
import { and, count, desc, eq, ilike, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { reservations } from '@/infra/database/schema';
import { AUDIT_ACTION, recordAudit } from '@/modules/staff/shared/audit';
import type { ActorParams } from '@/modules/tenants/tenants.service';
import { NotFoundError } from '@/shared/errors/AppError';
import { escapeLike } from '@/shared/text/escapeLike';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';

import { describeWebhookEvent, WEBHOOK_EVENT_STATE, type WebhookEventState } from './paymentWebhookEventState';

const logger = createLogger('payment-webhook-events');
const events = paymentWebhookEvents;
type EventRow = typeof events.$inferSelect;

export const WEBHOOK_EVENT_SCOPE = { ATTENTION: 'attention', ALL: 'all' } as const;
export type WebhookEventScope = (typeof WEBHOOK_EVENT_SCOPE)[keyof typeof WEBHOOK_EVENT_SCOPE];
export const WEBHOOK_REPROCESS_MAX_ITEMS = 50;
// Still waiting for a process, or processed without a charge / with a failure, or applied whose reservation update never concluded.
const isUnresolved = or(
  inArray(events.status, [WEBHOOK_EVENT_STATUS.RECEIVED, WEBHOOK_EVENT_STATUS.UNMATCHED, WEBHOOK_EVENT_STATUS.FAILED]),
  and(eq(events.status, WEBHOOK_EVENT_STATUS.APPLIED), isNull(events.hookedAt)),
);

export type WebhookEventView = {
  readonly id: string;
  readonly providerEventType: string;
  readonly state: WebhookEventState;
  readonly reason: string;
  readonly isGivenUp: boolean;
  readonly canReprocess: boolean;
  readonly attempts: number;
  readonly amountCents: number | null;
  readonly receivedAt: string;
  readonly processedAt: string | null;
};

// The SDK's notices screen (`WebhookEventsPanel`): its own fields, plus the plain reason and the reservation code (never the stored error text).
export type WebhookNotice = {
  readonly id: string; readonly provider: string; readonly eventId: string; readonly type: string; readonly providerEventType: string; readonly reference: string | null;
  readonly amountCents: number | null; readonly currency: string | null; readonly status: string; readonly attempts: number; readonly lastError: null; readonly lastErrorCode: string;
  readonly occurredAt: string; readonly receivedAt: string; readonly reason: string; readonly canReprocess: boolean; readonly reservationCode: string | null;
};
export type WebhookNoticePageParams = { readonly tenantId: string; readonly page: number; readonly pageSize: number; readonly search?: string | undefined; readonly statuses?: readonly string[] | undefined };

export const REPROCESS_OUTCOME = { SETTLED: 'settled', NOT_SETTLED: 'not_settled', NOT_FOUND: 'not_found' } as const;
export type ReprocessOutcome = (typeof REPROCESS_OUTCOME)[keyof typeof REPROCESS_OUTCOME];
export type ReprocessItemResult = { readonly eventId: string; readonly outcome: ReprocessOutcome; readonly state: WebhookEventState | undefined; readonly reason: string };
export type ReprocessSummary = { readonly attempted: number; readonly settled: number; readonly results: readonly ReprocessItemResult[] };

const SETTLED_STATES: ReadonlySet<WebhookEventState> = new Set([WEBHOOK_EVENT_STATE.DONE, WEBHOOK_EVENT_STATE.IGNORED]);
const NOT_FOUND_REASON = 'Aviso não encontrado.';

function toView(row: EventRow): WebhookEventView {
  return {
    id: row.id, providerEventType: row.providerEventType, ...describeWebhookEvent(row), attempts: row.attempts, amountCents: row.amountCents,
    receivedAt: row.receivedAt.toISOString(), processedAt: row.processedAt?.toISOString() ?? null,
  };
}

function toNotice(params: { readonly row: EventRow; readonly code: string | null }): WebhookNotice {
  const { row } = params;
  const described = describeWebhookEvent(row);
  return {
    id: row.id, provider: row.provider, eventId: row.eventId, type: row.type, providerEventType: row.providerEventType, reference: row.reference, amountCents: row.amountCents, currency: row.currency,
    status: row.status, attempts: row.attempts, lastError: null, lastErrorCode: described.state.toUpperCase(), occurredAt: row.occurredAt.toISOString(), receivedAt: row.receivedAt.toISOString(),
    reason: described.reason, canReprocess: described.canReprocess, reservationCode: params.code,
  };
}

// What the team sees and does about payment notices that did not settle. Every read and write is scoped by the company in the token; the stored error text never leaves (a plain-language reason does).
export class PaymentWebhookEventsService {
  constructor(private readonly dependencies: { readonly database: Database; readonly charges: Pick<ChargeModule['useCases'], 'reprocessWebhookEvent'> }) {}

  async list(params: { readonly tenantId: string; readonly scope: WebhookEventScope; readonly limit: number }): Promise<WebhookEventView[]> {
    const rows = await this.dependencies.database.select().from(events)
      .where(and(eq(events.tenantKey, params.tenantId), params.scope === WEBHOOK_EVENT_SCOPE.ATTENTION ? isUnresolved : undefined))
      .orderBy(desc(events.receivedAt)).limit(params.limit);
    return rows.map(toView);
  }

  // By page on the server, newest first; search by the provider's event id or the reservation code.
  async page(params: WebhookNoticePageParams): Promise<{ readonly data: WebhookNotice[]; readonly pagination: { readonly total: number; readonly page: number; readonly pageSize: number; readonly totalPages: number } }> {
    const { database } = this.dependencies;
    const reservationId = sql`substring(${events.reference} from ${'reservation:'.length + 1})`;
    const filters: SQL[] = [eq(events.tenantKey, params.tenantId)];
    if (params.statuses?.length) filters.push(inArray(events.status, [...params.statuses]));
    const search = params.search?.trim();
    if (search) {
      const pattern = `%${escapeLike(search)}%`;
      const byCode = sql`${reservationId} IN (SELECT ${reservations.id}::text FROM ${reservations} WHERE ${reservations.tenantId}::text = ${params.tenantId} AND ${reservations.code} ILIKE ${pattern})`;
      filters.push(or(ilike(events.eventId, pattern), byCode) as SQL);
    }
    const where = and(...filters);
    const [rows, totals] = await Promise.all([
      database.select({ event: events, code: reservations.code }).from(events).leftJoin(reservations, sql`${reservations.id}::text = ${reservationId}`)
        .where(where).orderBy(desc(events.receivedAt), desc(events.id)).limit(params.pageSize).offset((params.page - 1) * params.pageSize),
      database.select({ total: count() }).from(events).where(where),
    ]);
    const total = totals[0]?.total ?? 0;
    return { data: rows.map(({ event, code }) => toNotice({ row: event, code })), pagination: { total, page: params.page, pageSize: params.pageSize, totalPages: Math.max(1, Math.ceil(total / params.pageSize)) } };
  }

  async reprocessOne(params: ActorParams & { readonly eventId: string }): Promise<ReprocessItemResult> {
    const [result] = (await this.reprocess({ ...params, eventIds: [params.eventId] })).results;
    if (!result || result.outcome === REPROCESS_OUTCOME.NOT_FOUND) throw new NotFoundError('Aviso');
    return result;
  }

  // Without ids: every notice of the company still unresolved (up to the batch cap). One summary line per notice, whatever happened to it.
  async reprocess(params: ActorParams & { readonly eventIds?: readonly string[] | undefined }): Promise<ReprocessSummary> {
    const rows = await this.rowsToReprocess(params);
    const found = new Set(rows.map((row) => row.id));
    const missing = (params.eventIds ?? []).filter((eventId) => !found.has(eventId));
    const results: ReprocessItemResult[] = missing.map((eventId) => ({ eventId, outcome: REPROCESS_OUTCOME.NOT_FOUND, state: undefined, reason: NOT_FOUND_REASON }));
    // One at a time on purpose: each pass holds the notice's own lock and a second connection for the hook.
    for (const row of rows) results.push(await this.reprocessRow({ row, actor: params }));
    return { attempted: rows.length, settled: results.filter((result) => result.outcome === REPROCESS_OUTCOME.SETTLED).length, results };
  }

  private async rowsToReprocess(params: ActorParams & { readonly eventIds?: readonly string[] | undefined }): Promise<EventRow[]> {
    const { database } = this.dependencies;
    if (params.eventIds) return database.select().from(events).where(and(eq(events.tenantKey, params.tenantId), inArray(events.id, [...params.eventIds])));
    return database.select().from(events).where(and(eq(events.tenantKey, params.tenantId), isUnresolved)).orderBy(events.receivedAt).limit(WEBHOOK_REPROCESS_MAX_ITEMS);
  }

  private async reprocessRow(params: { readonly row: EventRow; readonly actor: ActorParams }): Promise<ReprocessItemResult> {
    const { row, actor } = params;
    const before = describeWebhookEvent(row);
    if (before.canReprocess) await this.tryProcess(row.id);
    const [after] = await this.dependencies.database.select().from(events).where(eq(events.id, row.id));
    const described = describeWebhookEvent(after ?? row);
    await recordAudit({
      executor: this.dependencies.database, tenantId: actor.tenantId, actorId: actor.actorId, ip: actor.ip, action: AUDIT_ACTION.PAYMENT_WEBHOOK_EVENT_REPROCESSED,
      targetKind: 'payment_webhook_event', targetId: row.id, metadata: { stateBefore: before.state, stateAfter: described.state },
    });
    return { eventId: row.id, outcome: SETTLED_STATES.has(described.state) ? REPROCESS_OUTCOME.SETTLED : REPROCESS_OUTCOME.NOT_SETTLED, state: described.state, reason: described.reason };
  }

  // The failure is already on the notice (state and attempts); the summary reads it from there.
  private async tryProcess(eventId: string): Promise<void> {
    try {
      await this.dependencies.charges.reprocessWebhookEvent({ eventId });
    } catch (error) {
      logger.warn('webhook event reprocess did not settle', { eventId, error: describeError(error) });
    }
  }
}
