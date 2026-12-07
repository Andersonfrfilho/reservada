// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq, isNotNull, notInArray, or, sql, type SQL } from 'drizzle-orm';

import type { Database, DatabaseExecutor } from '@/infra/database/connection';
import { guestAccounts, reservations } from '@/infra/database/schema';
import { DomainError } from '@/shared/errors/AppError';
import { ERROR_CODES } from '@/shared/errors/codes';
import { canonicalPhone } from '@/shared/text/formatters';

import { COUPON_ALREADY_USED_BY_PERSON_MESSAGE } from './campaign.constant';

// The same statuses whose use the coupon module got back (an expired hold is released by its timer).
const RELEASED_STATUSES = ['cancelled', 'refused', 'expired'];

export class CouponAlreadyUsedByPersonError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.COUPON_ALREADY_USED_BY_PERSON, message: COUPON_ALREADY_USED_BY_PERSON_MESSAGE, status: 409, details: [{ path: 'couponCode', message: COUPON_ALREADY_USED_BY_PERSON_MESSAGE }] });
  }
}

export type PersonIdentity = { readonly phone: string; readonly email: string | null | undefined; readonly guestAccountId: string | null | undefined };

function phoneKey(phone: string): string {
  return canonicalPhone(phone.replace(/\D/g, ''));
}

// One use per person (a typed coupon, the legacy automatic campaign or a quoted automatic offer alike): the same phone (ninth digit indifferent), e-mail (any case) or CPF already holding an open redemption.
// A refused, cancelled or expired reservation gave its use back, and a request without a price estimate never redeemed, so neither counts.
export async function hasPersonUsedCoupon(params: { readonly executor: DatabaseExecutor; readonly tenantId: string; readonly person: PersonIdentity }): Promise<boolean> {
  const { person } = params;
  const email = person.email?.trim().toLowerCase() || undefined;
  const requesterPersonHash = person.guestAccountId
    ? (await params.executor.select({ personHash: guestAccounts.cpfPersonHash }).from(guestAccounts).where(eq(guestAccounts.id, person.guestAccountId)).limit(1))[0]?.personHash ?? undefined
    : undefined;
  const open = await params.executor.select({ phone: reservations.guestPhone, email: reservations.guestEmail, personHash: guestAccounts.cpfPersonHash })
    .from(reservations).leftJoin(guestAccounts, eq(guestAccounts.id, reservations.guestAccountId))
    .where(and(eq(reservations.tenantId, params.tenantId), or(isNotNull(reservations.couponDiscountPercent), isNotNull(reservations.offerCampaignId)), isNotNull(reservations.discountedPriceCents), notInArray(reservations.status, RELEASED_STATUSES)));
  const wantedPhone = phoneKey(person.phone);
  return open.some((row) => phoneKey(row.phone) === wantedPhone || (email !== undefined && row.email?.toLowerCase() === email) || (requesterPersonHash !== undefined && row.personHash === requesterPersonHash));
}

const queues = new Map<string, Promise<unknown>>();

// Same company, same lock across processes (api takes site bookings, the worker runs the bot's).
function couponLockKey(tenantId: string): SQL {
  return sql`hashtextextended(${`coupon:${tenantId}`}, 0)`;
}

// Check-then-redeem must not interleave for one company, or two simultaneous requests of one person both pass.
// In process the calls queue up (one database connection held at a time); across processes a transaction-scoped advisory lock serializes them.
// With `transaction` (the caller's open transaction) the lock is taken on that same connection and lives until it ends: no second connection, no queue.
export async function withCouponLock<TResult>(params: {
  readonly database: Database; readonly tenantId: string; readonly work: () => Promise<TResult>; readonly transaction?: DatabaseExecutor | undefined;
}): Promise<TResult> {
  const { tenantId } = params;
  if (params.transaction) {
    await params.transaction.execute(sql`SELECT pg_advisory_xact_lock(${couponLockKey(tenantId)})`);
    return params.work();
  }
  const previous = queues.get(tenantId) ?? Promise.resolve();
  const locked = (): Promise<TResult> => params.database.transaction(async (transaction) => {
    await transaction.execute(sql`SELECT pg_advisory_xact_lock(${couponLockKey(tenantId)})`);
    return params.work();
  });
  const run = previous.catch(() => undefined).then(locked);
  const tail = run.catch(() => undefined);
  queues.set(tenantId, tail);
  try {
    return await run;
  } finally {
    if (queues.get(tenantId) === tail) queues.delete(tenantId);
  }
}
