// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, desc, eq, gte, inArray, isNotNull, lte, or, isNull } from 'drizzle-orm';

import type { DatabaseExecutor } from '@/infra/database/connection';
import { reservations } from '@/infra/database/schema';
import { evaluateOrderEligibility, NO_ORDER_RESTRICTION, type OrderEligibility } from '@/shared/booking/orderEligibility';
import { BirthDateRequiredError, MinimumAgeNotMetError, StayingGuestsOnlyError } from '@/shared/errors/AppError';

import { LIVE_RESERVATION_STATUSES } from './reservation.types';

export type OrderEligibilityParams = {
  readonly executor: DatabaseExecutor;
  readonly tenantId: string;
  readonly contactId?: string | undefined;
  readonly reservationId?: string | undefined;
  // Informed along with the order; otherwise the one stored on the stay or on the contact's latest booking.
  readonly birthDate?: string | null | undefined;
  readonly onDate: string;
  readonly eligibilities: readonly OrderEligibility[];
};

const isRestricted = (eligibility: OrderEligibility): boolean => eligibility.minimumAge !== undefined || eligibility.audience !== NO_ORDER_RESTRICTION.audience;

async function findBirthDate(params: OrderEligibilityParams): Promise<string | null> {
  if (params.birthDate) return params.birthDate;
  if (params.reservationId) {
    const [stay] = await params.executor.select({ birthDate: reservations.bookerBirthDate }).from(reservations)
      .where(and(eq(reservations.tenantId, params.tenantId), eq(reservations.id, params.reservationId)));
    if (stay?.birthDate) return stay.birthDate;
  }
  if (!params.contactId) return null;
  const [latest] = await params.executor.select({ birthDate: reservations.bookerBirthDate }).from(reservations)
    .where(and(eq(reservations.tenantId, params.tenantId), eq(reservations.contactId, params.contactId), isNotNull(reservations.bookerBirthDate)))
    .orderBy(desc(reservations.createdAt)).limit(1);
  return latest?.birthDate ?? null;
}

async function hasActiveStay(params: OrderEligibilityParams): Promise<boolean> {
  const owner = params.contactId ? eq(reservations.contactId, params.contactId) : params.reservationId ? eq(reservations.id, params.reservationId) : undefined;
  if (!owner) return false;
  const [stay] = await params.executor.select({ id: reservations.id }).from(reservations).where(and(
    eq(reservations.tenantId, params.tenantId), owner, eq(reservations.kind, 'lodging'), inArray(reservations.status, [...LIVE_RESERVATION_STATUSES]),
    lte(reservations.checkIn, params.onDate), or(isNull(reservations.checkOut), gte(reservations.checkOut, params.onDate)),
  )).limit(1);
  return stay !== undefined;
}

// Throws (400) when the person ordering may not take one of the items: not a staying guest, no birth date on file, or under the minimum age on the order date.
export async function assertEligibleToOrder(params: OrderEligibilityParams): Promise<void> {
  const restricted = params.eligibilities.filter(isRestricted);
  if (restricted.length === 0) return;
  const [birthDate, isStaying] = await Promise.all([findBirthDate(params), hasActiveStay(params)]);
  for (const eligibility of restricted) {
    const result = evaluateOrderEligibility({ eligibility, birthDate, onDate: params.onDate, hasActiveStay: isStaying });
    if (result === 'staying-guests-only') throw new StayingGuestsOnlyError();
    if (result === 'birth-date-missing') throw new BirthDateRequiredError(eligibility.minimumAge);
    if (result === 'too-young') throw new MinimumAgeNotMetError(eligibility.minimumAge);
  }
}
