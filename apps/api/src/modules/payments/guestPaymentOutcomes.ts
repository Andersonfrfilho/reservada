// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { CHARGE_STATUS } from '@adatechnology/payment-contracts';
import { charges } from '@adatechnology/payment-module/schema';
import { and, eq, inArray } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import type { ReservationRow } from '@/modules/reservations/reservation.types';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';
import { reportUnexpectedError } from '@/shared/observability/errorTracking';

import { GUEST_PAYMENT_OUTCOME, RESERVATION_CHARGE_REFERENCE_PREFIX, type GuestPaymentOutcome } from './reservationCharge.constant';

const logger = createLogger('guest-payment-outcomes');
// Only a prepaid hold that is waiting for the money or already confirmed has an outcome worth telling.
const OUTCOME_STATUSES: ReadonlySet<string> = new Set(['payment_confirming', 'confirmed']);
const REVERSED_STATUSES: ReadonlySet<string> = new Set([CHARGE_STATUS.REFUNDED, CHARGE_STATUS.CHARGEBACK]);

export type GuestPaymentOutcomes = ReadonlyMap<string, GuestPaymentOutcome | null>;

const referenceOf = (reservationId: string): string => `${RESERVATION_CHARGE_REFERENCE_PREFIX}${reservationId}`;

function outcomeOfStatuses(statuses: readonly string[]): GuestPaymentOutcome | null {
  if (statuses.includes(CHARGE_STATUS.APPROVED)) return GUEST_PAYMENT_OUTCOME.RECEIVED;
  return statuses.some((status) => REVERSED_STATUSES.has(status)) ? GUEST_PAYMENT_OUTCOME.ISSUE : null;
}

function isOutcomeRow(row: ReservationRow): boolean {
  return row.paymentMethod !== null && OUTCOME_STATUSES.has(row.status);
}

// One query for the whole list (every row is the guest's own, in one company). A failed read is `unknown` and is reported: never "nothing was paid".
export async function loadGuestPaymentOutcomes(params: { readonly database: Database; readonly rows: readonly ReservationRow[] }): Promise<GuestPaymentOutcomes> {
  const eligible = params.rows.filter(isOutcomeRow);
  const [first] = eligible;
  if (first === undefined) return new Map();
  try {
    const found = await params.database.select({ reference: charges.reference, status: charges.status }).from(charges)
      .where(and(eq(charges.tenantKey, first.tenantId), inArray(charges.reference, eligible.map((row) => referenceOf(row.id)))));
    const statusesOf = (row: ReservationRow): string[] => found.filter((charge) => charge.reference === referenceOf(row.id)).map((charge) => charge.status);
    return new Map(eligible.map((row) => [row.id, outcomeOfStatuses(statusesOf(row))]));
  } catch (error) {
    logger.error('guest payment outcomes unreadable, shown as unknown', { reservations: eligible.length, error: describeError(error) });
    reportUnexpectedError(error);
    return new Map(eligible.map((row) => [row.id, GUEST_PAYMENT_OUTCOME.UNKNOWN]));
  }
}
