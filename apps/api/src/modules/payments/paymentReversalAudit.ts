// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { StoredCharge } from '@adatechnology/payment-module';
import { and, eq, sql } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { auditEvents } from '@/infra/database/schema';
import { CHANGE_ORIGIN } from '@/modules/reservations/reservationChanges';
import type { ReservationRow } from '@/modules/reservations/reservation.types';
import { AUDIT_ACTION, AUDIT_ACTOR, recordAudit } from '@/modules/staff/shared/audit';

export type RecordPaymentReversalParams = {
  readonly row: ReservationRow;
  readonly charge: StoredCharge;
  readonly previousStatus: string | undefined;
  readonly eventId: string;
};
export type RecordPaymentReversal = (params: RecordPaymentReversalParams) => Promise<void>;

// The reservation's history tells that the money went back (refund) or was contested (chargeback), from the provider's notice: status, amount and the notice id, never the payer.
// The module repeats a hook until it concludes: the notice id keeps the entry single (lock + lookup in one transaction).
export function createPaymentReversalRecorder(database: Database): RecordPaymentReversal {
  return async ({ row, charge, previousStatus, eventId }) => {
    await database.transaction(async (transaction) => {
      await transaction.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`payment-reversal:${eventId}`}, 0))`);
      const [existing] = await transaction.select({ id: auditEvents.id }).from(auditEvents).where(and(
        eq(auditEvents.tenantId, row.tenantId), eq(auditEvents.action, AUDIT_ACTION.RESERVATION_PAYMENT_REVERSED), eq(auditEvents.targetId, row.id), sql`${auditEvents.metadata}->>'eventId' = ${eventId}`,
      ));
      if (existing) return;
      await recordAudit({
        executor: transaction, tenantId: row.tenantId, actorId: undefined, actorKind: AUDIT_ACTOR.SYSTEM, action: AUDIT_ACTION.RESERVATION_PAYMENT_REVERSED, targetKind: 'reservation', targetId: row.id,
        metadata: { origin: CHANGE_ORIGIN.STRIPE, eventId, amountCents: charge.amountCents, changes: [{ field: 'payment', from: previousStatus ?? null, to: charge.status }] },
      });
    });
  };
}
