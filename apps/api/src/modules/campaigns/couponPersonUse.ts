// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq, isNotNull, notInArray } from 'drizzle-orm';

import type { DatabaseExecutor } from '@/infra/database/connection';
import { guestAccounts, reservations } from '@/infra/database/schema';
import { DomainError } from '@/shared/errors/AppError';
import { ERROR_CODES } from '@/shared/errors/codes';
import { canonicalPhone } from '@/shared/text/formatters';

import { COUPON_ALREADY_USED_BY_PERSON_MESSAGE } from './campaign.constant';

const RELEASED_STATUSES = ['cancelled', 'refused'];

export class CouponAlreadyUsedByPersonError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.COUPON_ALREADY_USED_BY_PERSON, message: COUPON_ALREADY_USED_BY_PERSON_MESSAGE, status: 409, details: [{ path: 'couponCode', message: COUPON_ALREADY_USED_BY_PERSON_MESSAGE }] });
  }
}

export type PersonIdentity = { readonly phone: string; readonly email: string | null | undefined; readonly guestAccountId: string | null | undefined };

function phoneKey(phone: string): string {
  return canonicalPhone(phone.replace(/\D/g, ''));
}

// One use per person: the same phone (ninth digit indifferent), e-mail (any case) or CPF already holding an open redemption.
// A refused or cancelled reservation gave its use back, and a request without a price estimate never redeemed, so neither counts.
export async function hasPersonUsedCoupon(params: { readonly executor: DatabaseExecutor; readonly tenantId: string; readonly person: PersonIdentity }): Promise<boolean> {
  const { person } = params;
  const email = person.email?.trim().toLowerCase() || undefined;
  const requesterPersonHash = person.guestAccountId
    ? (await params.executor.select({ personHash: guestAccounts.cpfPersonHash }).from(guestAccounts).where(eq(guestAccounts.id, person.guestAccountId)).limit(1))[0]?.personHash ?? undefined
    : undefined;
  const open = await params.executor.select({ phone: reservations.guestPhone, email: reservations.guestEmail, personHash: guestAccounts.cpfPersonHash })
    .from(reservations).leftJoin(guestAccounts, eq(guestAccounts.id, reservations.guestAccountId))
    .where(and(eq(reservations.tenantId, params.tenantId), isNotNull(reservations.couponDiscountPercent), isNotNull(reservations.discountedPriceCents), notInArray(reservations.status, RELEASED_STATUSES)));
  const wantedPhone = phoneKey(person.phone);
  return open.some((row) => phoneKey(row.phone) === wantedPhone || (email !== undefined && row.email?.toLowerCase() === email) || (requesterPersonHash !== undefined && row.personHash === requesterPersonHash));
}

const queues = new Map<string, Promise<unknown>>();

// Check-then-redeem must not interleave for one company, or two simultaneous requests of one person both pass.
export async function withCouponLock<TResult>(tenantId: string, work: () => Promise<TResult>): Promise<TResult> {
  const previous = queues.get(tenantId) ?? Promise.resolve();
  const run = previous.catch(() => undefined).then(work);
  const tail = run.catch(() => undefined);
  queues.set(tenantId, tail);
  try {
    return await run;
  } finally {
    if (queues.get(tenantId) === tail) queues.delete(tenantId);
  }
}
