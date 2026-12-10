// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, desc, eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { dataDeletionRequests, guestAccounts } from '@/infra/database/schema';
import { DELETION_RESPONSE_DAYS } from '@/modules/legal/legal.constant';
import { PANEL_LINK, STAFF_NOTIFICATION_CATEGORY } from '@/modules/notification/staffNotification.constant';
import type { NotifyStaff } from '@/modules/notification/staffNotifier';
import { AUDIT_ACTION, AUDIT_ACTOR, recordAudit } from '@/modules/staff/shared/audit';
import { NotFoundError } from '@/shared/errors/AppError';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';
import { addDaysToIso } from '@/shared/time/dates';

export const DELETION_STATUS = { PENDING: 'pending', COMPLETED: 'completed', DECLINED: 'declined' } as const;
export type DeletionStatus = (typeof DELETION_STATUS)[keyof typeof DELETION_STATUS];

export type GuestDeletionState = { readonly status: DeletionStatus | 'none'; readonly requestedAt: string | null; readonly deadlineOn: string | null };

export type DeletionRequestItem = {
  readonly id: string;
  readonly status: DeletionStatus;
  readonly guestName: string;
  readonly guestPhone: string;
  readonly guestEmail: string | null;
  readonly requestedAt: string;
  readonly deadlineOn: string;
  readonly resolvedAt: string | null;
};

// What the team is told when a request arrives (best effort: a failed notice never loses the request).
const logger = createLogger('data-deletion');

export type DeletionRequestedEvent = { readonly tenantId: string; readonly requestId: string; readonly requestedAt: Date; readonly deadlineOn: string };

export class DataDeletionService {
  onRequested: ((event: DeletionRequestedEvent) => Promise<void>) | undefined;
  // Erased at once, without waiting for the team: data the guest can lose right away and nobody else needs (saved cards).
  eraseOnRequest: ((params: { readonly tenantId: string; readonly guestAccountId: string }) => Promise<void>) | undefined;

  constructor(private readonly database: Database, private readonly notifyStaff: NotifyStaff) {}

  // One open request per guest: asking again returns the one already waiting (nothing is created, nobody is notified twice).
  async request(params: { readonly tenantId: string; readonly guestAccountId: string; readonly ip: string }): Promise<GuestDeletionState & { readonly isNew: boolean }> {
    const outcome = await this.database.transaction(async (transaction) => {
      const [guest] = await transaction.select({ id: guestAccounts.id }).from(guestAccounts)
        .where(and(eq(guestAccounts.id, params.guestAccountId), eq(guestAccounts.tenantId, params.tenantId))).for('update');
      if (!guest) throw new NotFoundError('Conta');
      const [open] = await transaction.select().from(dataDeletionRequests)
        .where(and(eq(dataDeletionRequests.guestAccountId, guest.id), eq(dataDeletionRequests.status, DELETION_STATUS.PENDING)));
      if (open) return { row: open, isNew: false };
      const [created] = await transaction.insert(dataDeletionRequests).values({ tenantId: params.tenantId, guestAccountId: guest.id }).returning();
      if (!created) throw new Error('data deletion request not created');
      await recordAudit({
        executor: transaction, tenantId: params.tenantId, actorId: guest.id, actorKind: AUDIT_ACTOR.GUEST, ip: params.ip,
        action: AUDIT_ACTION.DATA_DELETION_REQUESTED, targetKind: 'guest_account', targetId: guest.id,
      });
      return { row: created, isNew: true };
    });
    // Best effort: the request is already recorded and the team erases the rest by hand.
    await this.eraseOnRequest?.({ tenantId: params.tenantId, guestAccountId: params.guestAccountId })
      .catch((error: unknown) => logger.warn('erase on request failed', { requestId: outcome.row.id, error: describeError(error) }));
    const state = toGuestState(outcome.row);
    if (outcome.isNew) await this.announce({ tenantId: params.tenantId, requestId: outcome.row.id, requestedAt: outcome.row.requestedAt, deadlineOn: state.deadlineOn ?? '' });
    return { ...state, isNew: outcome.isNew };
  }

  async stateOf(params: { readonly tenantId: string; readonly guestAccountId: string }): Promise<GuestDeletionState> {
    const [latest] = await this.database.select().from(dataDeletionRequests)
      .where(and(eq(dataDeletionRequests.guestAccountId, params.guestAccountId), eq(dataDeletionRequests.tenantId, params.tenantId)))
      .orderBy(desc(dataDeletionRequests.requestedAt)).limit(1);
    return latest ? toGuestState(latest) : { status: 'none', requestedAt: null, deadlineOn: null };
  }

  async listForStaff(params: { readonly tenantId: string; readonly status?: DeletionStatus | undefined }): Promise<DeletionRequestItem[]> {
    const rows = await this.database.select({ request: dataDeletionRequests, guest: guestAccounts }).from(dataDeletionRequests)
      .innerJoin(guestAccounts, eq(guestAccounts.id, dataDeletionRequests.guestAccountId))
      .where(and(eq(dataDeletionRequests.tenantId, params.tenantId), ...(params.status ? [eq(dataDeletionRequests.status, params.status)] : [])))
      .orderBy(desc(dataDeletionRequests.requestedAt)).limit(200);
    return rows.map(({ request, guest }) => ({
      id: request.id, status: request.status as DeletionStatus, guestName: guest.name, guestPhone: guest.phone, guestEmail: guest.email,
      requestedAt: request.requestedAt.toISOString(), deadlineOn: deadlineOf(request.requestedAt), resolvedAt: request.resolvedAt?.toISOString() ?? null,
    }));
  }

  // The team erased (or refused) by hand; this only records the outcome and who closed it.
  async resolve(params: { readonly tenantId: string; readonly requestId: string; readonly actorId: string; readonly ip: string; readonly outcome: typeof DELETION_STATUS.COMPLETED | typeof DELETION_STATUS.DECLINED }): Promise<void> {
    await this.database.transaction(async (transaction) => {
      const [updated] = await transaction.update(dataDeletionRequests).set({ status: params.outcome, resolvedAt: new Date(), resolvedBy: params.actorId })
        .where(and(eq(dataDeletionRequests.id, params.requestId), eq(dataDeletionRequests.tenantId, params.tenantId), eq(dataDeletionRequests.status, DELETION_STATUS.PENDING)))
        .returning({ guestAccountId: dataDeletionRequests.guestAccountId });
      if (!updated) throw new NotFoundError('Pedido');
      await recordAudit({
        executor: transaction, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip, targetKind: 'guest_account', targetId: updated.guestAccountId,
        action: params.outcome === DELETION_STATUS.COMPLETED ? AUDIT_ACTION.DATA_DELETION_COMPLETED : AUDIT_ACTION.DATA_DELETION_DECLINED,
      });
    });
  }

  private async announce(event: DeletionRequestedEvent): Promise<void> {
    await this.notifyStaff({
      tenantId: event.tenantId, category: STAFF_NOTIFICATION_CATEGORY.PRIVACY, title: 'Pedido de exclusão de dados',
      message: `Um hóspede pediu a exclusão da conta. Responder até ${event.deadlineOn.split('-').reverse().join('/')}.`,
      link: PANEL_LINK.DATA_DELETION, dedupeKey: `data-deletion:${event.requestId}`,
    });
    await this.onRequested?.(event).catch(() => undefined);
  }
}

function deadlineOf(requestedAt: Date): string {
  return addDaysToIso({ isoDate: requestedAt.toISOString().slice(0, 10), days: DELETION_RESPONSE_DAYS });
}

function toGuestState(row: typeof dataDeletionRequests.$inferSelect): GuestDeletionState {
  return { status: row.status as DeletionStatus, requestedAt: row.requestedAt.toISOString(), deadlineOn: deadlineOf(row.requestedAt) };
}
