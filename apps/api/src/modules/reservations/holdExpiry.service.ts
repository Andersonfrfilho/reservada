// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { PermanentJobError, type JobHandler, type JobRecord } from '@adatechnology/job-queue-contracts';
import { and, eq, sql } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { reservations } from '@/infra/database/schema';
import { RESERVATION_JOB_KIND } from '@/modules/shared/jobs/reservationJob.constant';
import { buildReservationJobKey, type ReservationJobScheduler } from '@/modules/shared/jobs/reservationJobScheduler';
import { AUDIT_ACTION, AUDIT_ACTOR, recordAudit } from '@/modules/staff/shared/audit';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';

import { HOLD_STATUS } from './holdGuards';
import type { ReservationsService } from './reservations.service';

const logger = createLogger('hold-expiry');
export const HOLD_EXPIRY_ORIGIN = 'hold_timer';

// Idempotent by contract: the same `holdNonce` (one per armed timer) never produces a second notice, whatever the channel.
export type HoldExpiredNotifier = (params: { readonly tenantId: string; readonly reservationId: string; readonly holdNonce: string }) => Promise<void>;

type HoldExpiryDependencies = {
  readonly database: Database;
  readonly scheduler: ReservationJobScheduler;
  readonly reservationsService: Pick<ReservationsService, 'releaseCoupon' | 'publish'>;
  readonly notifyGuest: HoldExpiredNotifier;
};

type ExpiryOutcome = 'expired' | 'already_expired' | 'closed' | 'superseded' | 'not_due_yet';

// The nonce armed with the timer (`expire_hold:<reservationId>:<nonce>`).
function holdNonceOf(job: JobRecord): string {
  const prefix = `${buildReservationJobKey({ kind: RESERVATION_JOB_KIND.EXPIRE_HOLD, reservationId: job.reference.id })}:`;
  return job.idempotencyKey.startsWith(prefix) ? job.idempotencyKey.slice(prefix.length) : job.id;
}

// The `expire_hold` timer. It re-reads the reservation under a row lock and acts on what it finds now, never on what was true when it was armed.
export function createExpireHoldHandler(dependencies: HoldExpiryDependencies): JobHandler {
  return async ({ job }) => {
    const tenantId = job.ownerRef;
    if (!tenantId) throw new PermanentJobError('expire_hold job without an owner');
    const reservationId = job.reference.id;
    const outcome = await expireIfDue({ ...dependencies, tenantId, reservationId, job });
    if (outcome === 'not_due_yet') throw new Error('hold deadline not reached by the database clock yet');
    if (outcome === 'expired') await afterExpiry({ ...dependencies, tenantId, reservationId });
    if (outcome === 'expired' || outcome === 'already_expired') await dependencies.notifyGuest({ tenantId, reservationId, holdNonce: holdNonceOf(job) });
    logger.info('expire_hold handled', { reservationId, outcome });
  };
}

async function expireIfDue(params: HoldExpiryDependencies & { readonly tenantId: string; readonly reservationId: string; readonly job: JobRecord }): Promise<ExpiryOutcome> {
  const { tenantId, reservationId } = params;
  return params.database.transaction(async (transaction) => {
    const [row] = await transaction.select({ status: reservations.status, deadline: reservations.holdExpiresAt, isDue: sql<boolean | null>`${reservations.holdExpiresAt} <= now()` })
      .from(reservations).where(and(eq(reservations.tenantId, tenantId), eq(reservations.id, reservationId))).for('update');
    if (!row) throw new PermanentJobError('reservation not found');
    // Swept by another hold: the sweep kept this timer alive so the guest hears about it, once.
    if (row.status === HOLD_STATUS.EXPIRED) return 'already_expired';
    if (row.status !== HOLD_STATUS.AWAITING_PAYMENT) return 'closed';
    if (!row.isDue) return row.deadline && row.deadline.getTime() <= params.job.runAt.getTime() ? 'not_due_yet' : 'superseded';
    await transaction.update(reservations).set({ status: HOLD_STATUS.EXPIRED, updatedAt: new Date() }).where(eq(reservations.id, reservationId));
    await params.scheduler.cancelPending({ reservationId }, { transaction });
    await recordAudit({
      executor: transaction, tenantId, actorId: undefined, actorKind: AUDIT_ACTOR.SYSTEM, action: AUDIT_ACTION.RESERVATION_STATUS_CHANGED, targetKind: 'reservation', targetId: reservationId,
      metadata: { from: HOLD_STATUS.AWAITING_PAYMENT, to: HOLD_STATUS.EXPIRED, origin: HOLD_EXPIRY_ORIGIN },
    });
    return 'expired';
  });
}

// After the commit: the coupon module has its own connection. A failure is logged, never undoes the expiry nor stops the notice.
async function afterExpiry(params: HoldExpiryDependencies & { readonly tenantId: string; readonly reservationId: string }): Promise<void> {
  const { tenantId, reservationId } = params;
  await params.reservationsService.releaseCoupon({ tenantId, reservationId })
    .catch((error: unknown) => logger.warn('expired hold kept its coupon use', { reservationId, error: describeError(error) }));
  params.reservationsService.publish({ tenantId, reservationId });
}
