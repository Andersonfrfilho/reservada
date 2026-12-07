// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, asc, eq, gt, inArray, lte, or, sql, type SQL } from 'drizzle-orm';

import type { DatabaseExecutor } from '@/infra/database/connection';
import { auditEvents, packageResources, reservationResourceClaims, reservations } from '@/infra/database/schema';
import { scheduleChargeCancellation } from '@/modules/payments/chargeCancellation';
import { RESERVATION_JOB_KIND } from '@/modules/shared/jobs/reservationJob.constant';
import type { ReservationJobScheduler } from '@/modules/shared/jobs/reservationJobScheduler';
import { AUDIT_ACTION, AUDIT_ACTOR, recordAudit } from '@/modules/staff/shared/audit';
import { BOOKING_RULES_LIMITS } from '@/shared/booking/bookingRules.constant';
import { ActiveHoldsPerNetworkLimitReachedError } from '@/shared/errors/AppError';
import { canonicalPhone, canonicalPhoneSql, normalizePhone } from '@/shared/text/formatters';
import { addDaysToIso } from '@/shared/time/dates';

import type { ReservationRow } from './reservation.types';

const HOLDABLE_KINDS: readonly string[] = ['lodging', 'event'];
export const HOLD_STATUS = { AWAITING_PAYMENT: 'awaiting_payment', PAYMENT_CONFIRMING: 'payment_confirming', EXPIRED: 'expired' } as const;
export const HOLD_SWEEP_ORIGIN = 'hold_deadline';
export const HOLD_SUPERSEDED_ORIGIN = 'superseded_by_new_hold';
// Claims of a stay can reach one day past its check-out (shared space that holds the check-out day): the window is widened, and sweeping an expired hold nearby is harmless.
const SWEEP_MARGIN_DAYS = 2;

// The phone as reservations store it (the contact's number, without the ninth-digit ambiguity).
function contactPhoneOf(rawPhone: string): string {
  return canonicalPhone(normalizePhone(rawPhone) ?? rawPhone.replace(/\D/g, ''));
}

// A pending request for a stay or an event with a package: what the panel can turn into a hold. A quote request qualifies too (the team
// types the negotiated price); `PlaceHoldService` demands that price for it.
export function isConvertibleRequest(row: Pick<ReservationRow, 'status' | 'requestType' | 'kind' | 'packageId'>): boolean {
  return row.status === 'pending' && HOLDABLE_KINDS.includes(row.kind) && row.packageId !== null;
}

export function isQuoteRequest(row: Pick<ReservationRow, 'requestType'>): boolean {
  return row.requestType === 'quote';
}

// The database clock decides what has lapsed (every process agrees); `now` is only the clock a test injects.
function referenceInstant(now: Date | undefined): Date | SQL {
  return now ?? sql`now()`;
}

// D1: a lapsed deadline never holds the dates, even with the worker stopped. Runs inside the transaction that places the new hold,
// before its insert. The swept hold keeps its `expire_hold` (the handler re-reads the status and tells the guest once); its other timers are cancelled.
export async function expireCollidingHolds(params: {
  readonly executor: DatabaseExecutor; readonly tenantId: string; readonly packageId: string; readonly checkIn: string; readonly checkOut: string | null;
  readonly now: Date | undefined; readonly scheduler: ReservationJobScheduler | undefined;
}): Promise<string[]> {
  const { executor, tenantId } = params;
  const links = await executor.select({ resourceId: packageResources.resourceId }).from(packageResources)
    .where(and(eq(packageResources.tenantId, tenantId), eq(packageResources.packageId, params.packageId)));
  const resourceIds = links.length > 0 ? links.map((link) => link.resourceId) : [params.packageId];
  const windowEnd = addDaysToIso({ isoDate: params.checkOut ?? params.checkIn, days: SWEEP_MARGIN_DAYS });
  const colliding = await executor.select({ id: reservations.id }).from(reservations)
    .innerJoin(reservationResourceClaims, eq(reservationResourceClaims.reservationId, reservations.id))
    .where(and(
      eq(reservations.tenantId, tenantId), eq(reservations.status, HOLD_STATUS.AWAITING_PAYMENT), lte(reservations.holdExpiresAt, referenceInstant(params.now)),
      inArray(reservationResourceClaims.resourceId, resourceIds), sql`${reservationResourceClaims.period} && daterange(${params.checkIn}::date, ${windowEnd}::date, '[)')`,
    )).for('update', { of: reservations });
  const ids = [...new Set(colliding.map((row) => row.id))];
  if (ids.length === 0) return [];
  const expired = await executor.update(reservations).set({ status: HOLD_STATUS.EXPIRED, updatedAt: new Date() })
    .where(and(inArray(reservations.id, ids), eq(reservations.status, HOLD_STATUS.AWAITING_PAYMENT))).returning({ id: reservations.id });
  // One by one: every call shares the transaction's single connection.
  for (const { id } of expired) {
    await params.scheduler?.cancelPending({ reservationId: id, keepKinds: [RESERVATION_JOB_KIND.EXPIRE_HOLD] }, { transaction: executor });
    if (params.scheduler) await scheduleChargeCancellation({ scheduler: params.scheduler, executor, tenantId, reservationId: id });
    await recordAudit({
      executor, tenantId, actorId: undefined, actorKind: AUDIT_ACTOR.SYSTEM, action: AUDIT_ACTION.RESERVATION_STATUS_CHANGED, targetKind: 'reservation', targetId: id,
      metadata: { from: HOLD_STATUS.AWAITING_PAYMENT, to: HOLD_STATUS.EXPIRED, origin: HOLD_SWEEP_ORIGIN },
    });
  }
  return expired.map(({ id }) => id);
}

// One contact at a time: two holds of the same person on different dates cannot both pass the limit. The phone and the e-mail are both identities
// of the contact, so both are locked, always in the same order (no deadlock between two requests that share one of them). The keys are hashed in the database.
// The limit never turns the guest away (decision of the owner, 2026-12-07): when the contact already has `maximum` reservations waiting for payment, the oldest ones
// are invalidated (status `expired`, dates freed, their timers and open charges cancelled, audited) so the new one fits. A reservation with money on it is never
// `awaiting_payment` (the first approved payment moves it on), so nothing paid is ever invalidated. The caller gives the coupon uses back after the commit.
export async function makeRoomForHold(params: {
  readonly executor: DatabaseExecutor; readonly tenantId: string; readonly phone: string; readonly email: string | null | undefined; readonly maximum: number; readonly now: Date | undefined;
  readonly scheduler: ReservationJobScheduler | undefined;
  // The dates of the new hold: the contact's other unpaid holds for exactly these dates are replaced by it (the guest changed their mind or retried), whatever the limit.
  readonly checkIn?: string | undefined; readonly checkOut?: string | null | undefined; readonly exceptReservationId?: string | undefined;
}): Promise<string[]> {
  const { executor } = params;
  const phone = contactPhoneOf(params.phone);
  const email = params.email?.trim().toLowerCase();
  const lockKeys = [`hold-contact:${params.tenantId}:phone:${phone}`, ...(email ? [`hold-contact:${params.tenantId}:email:${email}`] : [])].sort();
  for (const lockKey of lockKeys) await executor.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`);
  const sameContact = email
    ? or(eq(canonicalPhoneSql(reservations.guestPhone), phone), eq(sql`lower(${reservations.guestEmail})`, email))
    : eq(canonicalPhoneSql(reservations.guestPhone), phone);
  // A reservation with money on it (paid or authorized, the payment notice not applied yet) is never invalidated.
  const hasMoney = sql`EXISTS (SELECT 1 FROM payment.charges c WHERE c.tenant_key = ${params.tenantId} AND c.reference = 'reservation:' || ${reservations.id}::text AND c.status IN ('approved', 'authorized'))`;
  const open = await executor.select({ id: reservations.id, checkIn: reservations.checkIn, checkOut: reservations.checkOut }).from(reservations).where(and(
    eq(reservations.tenantId, params.tenantId), eq(reservations.status, HOLD_STATUS.AWAITING_PAYMENT), gt(reservations.holdExpiresAt, referenceInstant(params.now)), sameContact, sql`NOT ${hasMoney}`,
    ...(params.exceptReservationId ? [sql`${reservations.id} <> ${params.exceptReservationId}`] : []),
  )).orderBy(asc(reservations.createdAt)).for('update', { of: reservations });
  const isSameDates = (row: { readonly checkIn: string; readonly checkOut: string | null }): boolean => params.checkIn !== undefined && row.checkIn === params.checkIn && (row.checkOut ?? null) === (params.checkOut ?? null);
  const replaced = open.filter(isSameDates);
  const others = open.filter((row) => !isSameDates(row));
  const surplus = others.length - (params.maximum - 1);
  const ids = [...replaced, ...(surplus > 0 ? others.slice(0, surplus) : [])].map((row) => row.id);
  if (ids.length === 0) return [];
  const invalidated = await executor.update(reservations).set({ status: HOLD_STATUS.EXPIRED, updatedAt: new Date() })
    .where(and(inArray(reservations.id, ids), eq(reservations.status, HOLD_STATUS.AWAITING_PAYMENT))).returning({ id: reservations.id });
  for (const { id } of invalidated) {
    // The guest just asked for another reservation: no "deadline passed" notice, so every timer goes.
    await params.scheduler?.cancelPending({ reservationId: id }, { transaction: executor });
    if (params.scheduler) await scheduleChargeCancellation({ scheduler: params.scheduler, executor, tenantId: params.tenantId, reservationId: id });
    await recordAudit({
      executor, tenantId: params.tenantId, actorId: undefined, actorKind: AUDIT_ACTOR.SYSTEM, action: AUDIT_ACTION.RESERVATION_STATUS_CHANGED, targetKind: 'reservation', targetId: id,
      metadata: { from: HOLD_STATUS.AWAITING_PAYMENT, to: HOLD_STATUS.EXPIRED, origin: HOLD_SUPERSEDED_ORIGIN },
    });
  }
  return invalidated.map(({ id }) => id);
}

// The longest a hold can wait for payment, plus a day: an older creation cannot be behind an open hold, so the audit scan stays short.
const NETWORK_SCAN_MINUTES = BOOKING_RULES_LIMITS.holdMinutes.maximum + 24 * 60;

// Site holds per network address. The address is not stored on the reservation: the creation's audit entry carries it (same transaction, same value).
// One request per address at a time (advisory lock), so two parallel requests cannot both pass. Panel and robot holds are not counted (staff IP, Meta IP).
export async function assertNetworkHoldLimit(params: {
  readonly executor: DatabaseExecutor; readonly tenantId: string; readonly ip: string | undefined; readonly maximum: number; readonly now: Date | undefined;
}): Promise<void> {
  const { executor, ip } = params;
  if (!ip) return;
  await executor.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`hold-network:${params.tenantId}:${ip}`}, 0))`);
  const reference = referenceInstant(params.now);
  const [row] = await executor.select({ total: sql<number>`count(DISTINCT ${reservations.id})::int` }).from(auditEvents)
    .innerJoin(reservations, eq(sql`${reservations.id}::text`, auditEvents.targetId))
    .where(and(
      eq(auditEvents.tenantId, params.tenantId), eq(auditEvents.action, AUDIT_ACTION.RESERVATION_CREATED), eq(auditEvents.targetKind, 'reservation'), eq(auditEvents.ip, ip),
      sql`${auditEvents.metadata} ->> 'channel' = 'site'`,
      // Audit rows carry the database clock (never the injected one), so the scan window is the database's too.
      gt(auditEvents.createdAt, sql`now() - make_interval(mins => ${NETWORK_SCAN_MINUTES})`),
      eq(reservations.tenantId, params.tenantId), eq(reservations.status, HOLD_STATUS.AWAITING_PAYMENT), gt(reservations.holdExpiresAt, reference),
    ));
  if ((row?.total ?? 0) >= params.maximum) throw new ActiveHoldsPerNetworkLimitReachedError();
}
