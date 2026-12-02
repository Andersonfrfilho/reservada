// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq, gt, inArray, lte, or, sql } from 'drizzle-orm';

import type { DatabaseExecutor } from '@/infra/database/connection';
import { packageResources, reservationResourceClaims, reservations } from '@/infra/database/schema';
import type { ReservationJobScheduler } from '@/modules/shared/jobs/reservationJobScheduler';
import { AUDIT_ACTION, AUDIT_ACTOR, recordAudit } from '@/modules/staff/shared/audit';
import { ActiveHoldsLimitReachedError } from '@/shared/errors/AppError';
import { canonicalPhone, canonicalPhoneSql, normalizePhone } from '@/shared/text/formatters';
import { addDaysToIso } from '@/shared/time/dates';

export const HOLD_STATUS = { AWAITING_PAYMENT: 'awaiting_payment', EXPIRED: 'expired' } as const;
export const HOLD_SWEEP_ORIGIN = 'hold_deadline';
// Claims of a stay can reach one day past its check-out (shared space that holds the check-out day): the window is widened, and sweeping an expired hold nearby is harmless.
const SWEEP_MARGIN_DAYS = 2;

// The phone as reservations store it (the contact's number, without the ninth-digit ambiguity).
function contactPhoneOf(rawPhone: string): string {
  return canonicalPhone(normalizePhone(rawPhone) ?? rawPhone.replace(/\D/g, ''));
}

// D1: a lapsed deadline never holds the dates, even with the worker stopped. Runs inside the transaction that places the new hold,
// before its insert; the job that notifies the guest is cancelled with the rest of the timers (the guest sees the hold as expired).
export async function expireCollidingHolds(params: {
  readonly executor: DatabaseExecutor; readonly tenantId: string; readonly packageId: string; readonly checkIn: string; readonly checkOut: string | null;
  readonly now: Date; readonly scheduler: ReservationJobScheduler | undefined;
}): Promise<string[]> {
  const { executor, tenantId } = params;
  const links = await executor.select({ resourceId: packageResources.resourceId }).from(packageResources)
    .where(and(eq(packageResources.tenantId, tenantId), eq(packageResources.packageId, params.packageId)));
  const resourceIds = links.length > 0 ? links.map((link) => link.resourceId) : [params.packageId];
  const windowEnd = addDaysToIso({ isoDate: params.checkOut ?? params.checkIn, days: SWEEP_MARGIN_DAYS });
  const colliding = await executor.select({ id: reservations.id }).from(reservations)
    .innerJoin(reservationResourceClaims, eq(reservationResourceClaims.reservationId, reservations.id))
    .where(and(
      eq(reservations.tenantId, tenantId), eq(reservations.status, HOLD_STATUS.AWAITING_PAYMENT), lte(reservations.holdExpiresAt, params.now),
      inArray(reservationResourceClaims.resourceId, resourceIds), sql`${reservationResourceClaims.period} && daterange(${params.checkIn}::date, ${windowEnd}::date, '[)')`,
    )).for('update', { of: reservations });
  const ids = [...new Set(colliding.map((row) => row.id))];
  if (ids.length === 0) return [];
  const expired = await executor.update(reservations).set({ status: HOLD_STATUS.EXPIRED, updatedAt: new Date() })
    .where(and(inArray(reservations.id, ids), eq(reservations.status, HOLD_STATUS.AWAITING_PAYMENT))).returning({ id: reservations.id });
  await Promise.all(expired.map(async ({ id }) => {
    await params.scheduler?.cancelPending({ reservationId: id }, { transaction: executor });
    await recordAudit({
      executor, tenantId, actorId: undefined, actorKind: AUDIT_ACTOR.SYSTEM, action: AUDIT_ACTION.RESERVATION_STATUS_CHANGED, targetKind: 'reservation', targetId: id,
      metadata: { from: HOLD_STATUS.AWAITING_PAYMENT, to: HOLD_STATUS.EXPIRED, origin: HOLD_SWEEP_ORIGIN },
    });
  }));
  return expired.map(({ id }) => id);
}

// One contact at a time: two holds of the same person on different dates cannot both pass the limit. The key (a hash) never leaves the database.
export async function assertHoldLimit(params: {
  readonly executor: DatabaseExecutor; readonly tenantId: string; readonly phone: string; readonly email: string | null | undefined; readonly maximum: number; readonly now: Date;
}): Promise<void> {
  const { executor } = params;
  const phone = contactPhoneOf(params.phone);
  const email = params.email?.trim().toLowerCase();
  await executor.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`hold-contact:${params.tenantId}:${phone}`}, 0))`);
  const sameContact = email
    ? or(eq(canonicalPhoneSql(reservations.guestPhone), phone), eq(sql`lower(${reservations.guestEmail})`, email))
    : eq(canonicalPhoneSql(reservations.guestPhone), phone);
  const [row] = await executor.select({ total: sql<number>`count(*)::int` }).from(reservations).where(and(
    eq(reservations.tenantId, params.tenantId), eq(reservations.status, HOLD_STATUS.AWAITING_PAYMENT), gt(reservations.holdExpiresAt, params.now), sameContact,
  ));
  if ((row?.total ?? 0) >= params.maximum) throw new ActiveHoldsLimitReachedError(params.maximum);
}
