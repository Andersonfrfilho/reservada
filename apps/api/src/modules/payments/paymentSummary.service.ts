// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { CHARGE_STATUS } from '@adatechnology/payment-contracts';
import { charges } from '@adatechnology/payment-module/schema';
import { and, count, eq, gte, inArray, isNotNull, lte, ne, sql, sum } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { reservations, tenants } from '@/infra/database/schema';
import { HOLD_STATUS } from '@/modules/reservations/holdGuards';
import { NotFoundError } from '@/shared/errors/AppError';

import { RESERVATION_CHARGE_PURPOSE, RESERVATION_CHARGE_REFERENCE_PREFIX } from './reservationCharge.constant';

export type PaymentSummary = {
  readonly period: { readonly from: string; readonly to: string };
  // The stay's money approved in the period, net of refunds, by how it was paid (the security deposit is not revenue and stays apart).
  readonly received: { readonly totalCents: number; readonly byMethod: readonly { readonly method: string; readonly amountCents: number; readonly count: number }[] };
  // Open stay charges today, and confirmed stays whose balance was not charged yet.
  readonly receivable: { readonly pendingCents: number; readonly pendingCount: number; readonly balanceToChargeCents: number; readonly balanceToChargeCount: number };
  readonly securityDeposits: { readonly heldCents: number; readonly heldCount: number };
  // Paid pre-reservations placed in the period and where they ended.
  readonly conversion: { readonly holds: number; readonly confirmed: number; readonly expired: number; readonly waiting: number; readonly rate: number | null };
  readonly reversals: { readonly refunded: number; readonly chargebacks: number };
};

const WAITING_STATUSES: readonly string[] = [HOLD_STATUS.AWAITING_PAYMENT, HOLD_STATUS.PAYMENT_CONFIRMING];
const toNumber = (value: unknown): number => Number(value ?? 0);

// The owner's view of the money (T3.8): what came in and how, what is still to come, the deposits held, and how many paid pre-reservations became stays.
// Every figure is scoped by the company in the token; the period is in the company's own time zone.
export class PaymentSummaryService {
  constructor(private readonly database: Database) {}

  async summarize(params: { readonly tenantId: string; readonly from: string; readonly to: string }): Promise<PaymentSummary> {
    const timeZone = await this.timeZoneOf(params.tenantId);
    const localDay = (column: typeof charges.updatedAt | typeof reservations.createdAt) => sql`(${column} AT TIME ZONE ${timeZone})::date`;
    const inPeriod = (column: typeof charges.updatedAt | typeof reservations.createdAt) => and(gte(localDay(column), sql`${params.from}::date`), lte(localDay(column), sql`${params.to}::date`));
    const ofCompany = eq(charges.tenantKey, params.tenantId);
    const isStay = ne(charges.purpose, RESERVATION_CHARGE_PURPOSE.SECURITY_DEPOSIT);
    const method = sql<string>`coalesce(${charges.manualMethod}, ${charges.kind})`;
    const [byMethod, pending, deposits, reversals, holds, balances] = await Promise.all([
      this.database.select({ method, amountCents: sum(sql`${charges.amountCents} - ${charges.refundedCents}`), count: count() }).from(charges)
        .where(and(ofCompany, isStay, eq(charges.status, CHARGE_STATUS.APPROVED), inPeriod(charges.updatedAt))).groupBy(method),
      this.database.select({ amountCents: sum(charges.amountCents), count: count() }).from(charges).where(and(ofCompany, isStay, eq(charges.status, CHARGE_STATUS.PENDING))),
      this.database.select({ amountCents: sum(sql`${charges.amountCents} - ${charges.refundedCents}`), count: count() }).from(charges)
        .where(and(ofCompany, eq(charges.purpose, RESERVATION_CHARGE_PURPOSE.SECURITY_DEPOSIT), eq(charges.status, CHARGE_STATUS.APPROVED), sql`${charges.amountCents} > ${charges.refundedCents}`)),
      this.database.select({ status: charges.status, count: count() }).from(charges)
        .where(and(ofCompany, inArray(charges.status, [CHARGE_STATUS.REFUNDED, CHARGE_STATUS.CHARGEBACK]), inPeriod(charges.updatedAt))).groupBy(charges.status),
      this.database.select({ status: reservations.status, count: count() }).from(reservations)
        .where(and(eq(reservations.tenantId, params.tenantId), isNotNull(reservations.paymentTotalCents), inPeriod(reservations.createdAt))).groupBy(reservations.status),
      this.balancesToCharge(params.tenantId),
    ]);
    const holdCount = (status: string) => toNumber(holds.find((row) => row.status === status)?.count);
    const total = holds.reduce((accumulated, row) => accumulated + toNumber(row.count), 0);
    const confirmed = holdCount('confirmed');
    return {
      period: { from: params.from, to: params.to },
      received: { totalCents: byMethod.reduce((accumulated, row) => accumulated + toNumber(row.amountCents), 0), byMethod: byMethod.map((row) => ({ method: row.method, amountCents: toNumber(row.amountCents), count: toNumber(row.count) })) },
      receivable: { pendingCents: toNumber(pending[0]?.amountCents), pendingCount: toNumber(pending[0]?.count), ...balances },
      securityDeposits: { heldCents: toNumber(deposits[0]?.amountCents), heldCount: toNumber(deposits[0]?.count) },
      conversion: { holds: total, confirmed, expired: holdCount(HOLD_STATUS.EXPIRED), waiting: WAITING_STATUSES.reduce((accumulated, status) => accumulated + holdCount(status), 0), rate: total === 0 ? null : confirmed / total },
      reversals: { refunded: toNumber(reversals.find((row) => row.status === CHARGE_STATUS.REFUNDED)?.count), chargebacks: toNumber(reversals.find((row) => row.status === CHARGE_STATUS.CHARGEBACK)?.count) },
    };
  }

  // Confirmed stays still to come whose balance has no open or paid charge yet: money the company expects but has not asked for.
  private async balancesToCharge(tenantId: string): Promise<{ readonly balanceToChargeCents: number; readonly balanceToChargeCount: number }> {
    const hasBalanceCharge = sql`EXISTS (SELECT 1 FROM ${charges} WHERE ${charges.tenantKey} = ${tenantId} AND ${charges.reference} = ${RESERVATION_CHARGE_REFERENCE_PREFIX} || ${reservations.id}::text
      AND ${charges.purpose} = ${RESERVATION_CHARGE_PURPOSE.BALANCE} AND ${charges.status} IN (${CHARGE_STATUS.PENDING}, ${CHARGE_STATUS.APPROVED}))`;
    const [row] = await this.database.select({ amountCents: sum(reservations.balanceCents), count: count() }).from(reservations)
      .where(and(eq(reservations.tenantId, tenantId), eq(reservations.status, 'confirmed'), sql`${reservations.balanceCents} > 0`, sql`${reservations.checkIn} >= current_date`, sql`NOT ${hasBalanceCharge}`));
    return { balanceToChargeCents: toNumber(row?.amountCents), balanceToChargeCount: toNumber(row?.count) };
  }

  private async timeZoneOf(tenantId: string): Promise<string> {
    const [tenant] = await this.database.select({ timezone: tenants.timezone }).from(tenants).where(eq(tenants.id, tenantId));
    if (!tenant) throw new NotFoundError('Empresa');
    return tenant.timezone;
  }
}
