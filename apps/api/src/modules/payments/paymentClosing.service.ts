// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { CHARGE_STATUS } from '@adatechnology/payment-contracts';
import { chargeRefunds, charges } from '@adatechnology/payment-module/schema';
import { and, eq, gte, inArray, isNotNull, lte, ne, sql, type AnyColumn, type SQL } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { auditEvents, reservations, tenants } from '@/infra/database/schema';
import { AUDIT_ACTION } from '@/modules/staff/shared/audit';
import { NotFoundError } from '@/shared/errors/AppError';

import type { PaymentSummaryService } from './paymentSummary.service';
import { RESERVATION_CHARGE_PURPOSE, RESERVATION_CHARGE_REFERENCE_PREFIX } from './reservationCharge.constant';

export const CLOSING_GROUP_BY = { DAY: 'day', WEEK: 'week', MONTH: 'month' } as const;
export type ClosingGroupBy = (typeof CLOSING_GROUP_BY)[keyof typeof CLOSING_GROUP_BY];

// Sales = confirmed reservations made in the period, at the price they were sold: list price, the automatic offer's share, the coupon's share and what was left to pay.
export type ClosingSales = {
  readonly count: number;
  readonly withCouponCount: number;
  readonly grossCents: number;
  readonly offerDiscountCents: number;
  readonly couponDiscountCents: number;
  readonly netCents: number;
};

export type ClosingRow = ClosingSales & {
  // First day of the day, week (Monday) or month, in the company's time zone.
  readonly bucket: string;
  readonly receivedCents: number;
  readonly refundedCents: number;
};

export type ClosingMethod = { readonly method: string; readonly amountCents: number; readonly count: number };
export type ClosingCoupon = { readonly code: string; readonly count: number; readonly grossCents: number; readonly discountCents: number; readonly netCents: number };
export type ClosingOffer = { readonly name: string; readonly count: number; readonly discountCents: number };
export type ClosingPackage = ClosingSales & { readonly packageName: string; readonly receivedCents: number };

export type PaymentClosing = {
  readonly period: { readonly from: string; readonly to: string };
  readonly groupBy: ClosingGroupBy;
  readonly sales: ClosingSales;
  // The stay's money approved in the period by how it was paid, net of refunds (the security deposit apart: it is not revenue).
  readonly received: { readonly totalCents: number; readonly byMethod: readonly ClosingMethod[] };
  readonly refunds: { readonly stayCents: number; readonly stayCount: number; readonly chargebackCount: number };
  // Reservations made in the period that ended cancelled, refused or expired, and what they would have been worth.
  readonly lost: { readonly count: number; readonly netCents: number };
  readonly securityDeposits: { readonly receivedCents: number; readonly refundedCents: number; readonly retainedCents: number; readonly heldCents: number };
  // Today's picture (not of the period): open stay charges and balances of confirmed stays not charged yet.
  readonly receivable: { readonly pendingCents: number; readonly balanceToChargeCents: number };
  readonly rows: readonly ClosingRow[];
  readonly coupons: readonly ClosingCoupon[];
  readonly offers: readonly ClosingOffer[];
  readonly packages: readonly ClosingPackage[];
};

const LOST_STATUSES = ['cancelled', 'refused', 'expired'];
const NO_PACKAGE = 'Sem pacote';
// Grouping by position: the bucket expressions carry the time zone as a bound parameter, and Postgres never sees two `$n` as the same expression.
const FIRST_COLUMN = sql`1`;
const toNumber = (value: unknown): number => Number(value ?? 0);

// The price columns of a reservation. A paid hold (staging flow) froze the list price, the offer and the coupon; an older request only has the estimate, the coupon's percent
// and the estimate after the coupon, so the coupon's share is the difference. A reservation with no price at all is not a sale with a value and stays out.
const GROSS = sql<number>`coalesce(${reservations.listPriceCents}, ${reservations.estimatedPriceCents})`;
const NET = sql<number>`coalesce(${reservations.paymentTotalCents}, ${reservations.discountedPriceCents}, ${reservations.estimatedPriceCents})`;
const OFFER = sql<number>`coalesce(${reservations.offerDiscountCents}, 0)`;
const COUPON = sql<number>`coalesce(${reservations.couponDiscountCents}, CASE WHEN ${reservations.couponCode} IS NOT NULL AND ${reservations.discountedPriceCents} IS NOT NULL
  THEN greatest(${reservations.estimatedPriceCents} - ${reservations.discountedPriceCents}, 0) ELSE 0 END)`;
const salesColumns = {
  count: sql<number>`count(*)`,
  withCouponCount: sql<number>`count(*) FILTER (WHERE ${COUPON} > 0)`,
  grossCents: sql<number>`coalesce(sum(${GROSS}), 0)`,
  offerDiscountCents: sql<number>`coalesce(sum(${OFFER}), 0)`,
  couponDiscountCents: sql<number>`coalesce(sum(${COUPON}), 0)`,
  netCents: sql<number>`coalesce(sum(${NET}), 0)`,
};

function toSales(row: Partial<Record<keyof ClosingSales, unknown>> | undefined): ClosingSales {
  return {
    count: toNumber(row?.count), withCouponCount: toNumber(row?.withCouponCount), grossCents: toNumber(row?.grossCents),
    offerDiscountCents: toNumber(row?.offerDiscountCents), couponDiscountCents: toNumber(row?.couponDiscountCents), netCents: toNumber(row?.netCents),
  };
}

// The closing report (fechamento) the owner and the accountant read: sales at full price and after the discounts, by coupon, offer and package, what came in and how,
// refunds, security deposits and what is still to come, grouped by day, week or month. Every figure is scoped by the company in the token; days are the company's.
export class PaymentClosingService {
  constructor(private readonly dependencies: { readonly database: Database; readonly summary: PaymentSummaryService }) {}

  async close(params: { readonly tenantId: string; readonly from: string; readonly to: string; readonly groupBy: ClosingGroupBy }): Promise<PaymentClosing> {
    const { database } = this.dependencies;
    const timeZone = await this.timeZoneOf(params.tenantId);
    const localDay = (column: SQL | AnyColumn) => sql`(${column} AT TIME ZONE ${timeZone})::date`;
    const inPeriod = (column: SQL | AnyColumn) => and(gte(localDay(column), sql`${params.from}::date`), lte(localDay(column), sql`${params.to}::date`));
    const bucketOf = (column: SQL | AnyColumn) => params.groupBy === CLOSING_GROUP_BY.DAY
      ? sql<string>`to_char(${localDay(column)}, 'YYYY-MM-DD')`
      : sql<string>`to_char(date_trunc(${params.groupBy}, ${localDay(column)})::date, 'YYYY-MM-DD')`;

    const isSale = and(eq(reservations.tenantId, params.tenantId), eq(reservations.status, 'confirmed'), sql`${GROSS} IS NOT NULL`, inPeriod(reservations.createdAt));
    const ofCompany = eq(charges.tenantKey, params.tenantId);
    const isStay = ne(charges.purpose, RESERVATION_CHARGE_PURPOSE.SECURITY_DEPOSIT);
    const isDeposit = eq(charges.purpose, RESERVATION_CHARGE_PURPOSE.SECURITY_DEPOSIT);
    const approvedStay = and(ofCompany, isStay, eq(charges.status, CHARGE_STATUS.APPROVED), inPeriod(charges.updatedAt));
    const netCharge = sql<number>`${charges.amountCents} - ${charges.refundedCents}`;
    const method = sql<string>`coalesce(${charges.manualMethod}, ${charges.kind})`;
    const saleBucket = bucketOf(reservations.createdAt);
    const chargeBucket = bucketOf(charges.updatedAt);
    const refundBucket = bucketOf(chargeRefunds.updatedAt);
    const sentRefund = and(eq(chargeRefunds.tenantKey, params.tenantId), eq(chargeRefunds.status, 'sent'), inPeriod(chargeRefunds.updatedAt));
    const reservationOfCharge = sql`${RESERVATION_CHARGE_REFERENCE_PREFIX} || ${reservations.id}::text = ${charges.reference}`;
    const packageName = sql<string>`coalesce(${reservations.packageName}, ${NO_PACKAGE})`;

    const [sales, salesByBucket, receivedByBucket, byMethod, refundsByBucket, depositRefunds, chargebacks, deposits, retained, lost, coupons, offers, packages, receivedByPackage, summary] = await Promise.all([
      database.select(salesColumns).from(reservations).where(isSale),
      database.select({ bucket: saleBucket, ...salesColumns }).from(reservations).where(isSale).groupBy(FIRST_COLUMN),
      database.select({ bucket: chargeBucket, amountCents: sql<number>`coalesce(sum(${netCharge}), 0)` }).from(charges).where(approvedStay).groupBy(FIRST_COLUMN),
      database.select({ method, amountCents: sql<number>`coalesce(sum(${netCharge}), 0)`, count: sql<number>`count(*)` }).from(charges).where(approvedStay).groupBy(FIRST_COLUMN),
      database.select({ bucket: refundBucket, amountCents: sql<number>`coalesce(sum(${chargeRefunds.amountCents}), 0)`, count: sql<number>`count(*)` }).from(chargeRefunds)
        .innerJoin(charges, eq(charges.id, chargeRefunds.chargeId)).where(and(sentRefund, isStay)).groupBy(FIRST_COLUMN),
      database.select({ amountCents: sql<number>`coalesce(sum(${chargeRefunds.amountCents}), 0)` }).from(chargeRefunds)
        .innerJoin(charges, eq(charges.id, chargeRefunds.chargeId)).where(and(sentRefund, isDeposit)),
      database.select({ count: sql<number>`count(*)` }).from(charges).where(and(ofCompany, eq(charges.status, CHARGE_STATUS.CHARGEBACK), inPeriod(charges.updatedAt))),
      database.select({ amountCents: sql<number>`coalesce(sum(${charges.amountCents}), 0)` }).from(charges)
        .where(and(ofCompany, isDeposit, inArray(charges.status, [CHARGE_STATUS.APPROVED, CHARGE_STATUS.REFUNDED]), inPeriod(charges.updatedAt))),
      database.select({ amountCents: sql<number>`coalesce(sum((${auditEvents.metadata} ->> 'retainedCents')::int), 0)` }).from(auditEvents)
        .where(and(eq(auditEvents.tenantId, params.tenantId), eq(auditEvents.action, AUDIT_ACTION.RESERVATION_REFUND_STEP), sql`${auditEvents.metadata} ->> 'step' = 'retained'`, inPeriod(auditEvents.createdAt))),
      database.select({ count: sql<number>`count(*)`, netCents: sql<number>`coalesce(sum(${NET}), 0)` }).from(reservations)
        .where(and(eq(reservations.tenantId, params.tenantId), inArray(reservations.status, LOST_STATUSES), inPeriod(reservations.createdAt))),
      database.select({ code: sql<string>`upper(${reservations.couponCode})`, count: sql<number>`count(*)`, grossCents: salesColumns.grossCents, discountCents: salesColumns.couponDiscountCents, netCents: salesColumns.netCents })
        .from(reservations).where(and(isSale, isNotNull(reservations.couponCode), sql`${COUPON} > 0`)).groupBy(FIRST_COLUMN),
      database.select({ name: reservations.offerName, count: sql<number>`count(*)`, discountCents: salesColumns.offerDiscountCents })
        .from(reservations).where(and(isSale, isNotNull(reservations.offerName), sql`${OFFER} > 0`)).groupBy(reservations.offerName),
      database.select({ packageName, ...salesColumns }).from(reservations).where(isSale).groupBy(FIRST_COLUMN),
      database.select({ packageName, amountCents: sql<number>`coalesce(sum(${netCharge}), 0)` }).from(charges)
        .innerJoin(reservations, and(eq(reservations.tenantId, params.tenantId), reservationOfCharge)).where(approvedStay).groupBy(FIRST_COLUMN),
      this.dependencies.summary.summarize({ tenantId: params.tenantId, from: params.from, to: params.to }),
    ]);

    const rowsByBucket = new Map<string, ClosingRow>();
    const rowOf = (bucket: string): ClosingRow => rowsByBucket.get(bucket) ?? { bucket, ...toSales(undefined), receivedCents: 0, refundedCents: 0 };
    for (const row of salesByBucket) rowsByBucket.set(row.bucket, { ...rowOf(row.bucket), ...toSales(row) });
    for (const row of receivedByBucket) rowsByBucket.set(row.bucket, { ...rowOf(row.bucket), receivedCents: toNumber(row.amountCents) });
    for (const row of refundsByBucket) rowsByBucket.set(row.bucket, { ...rowOf(row.bucket), refundedCents: toNumber(row.amountCents) });
    const receivedOfPackage = new Map(receivedByPackage.map((row) => [row.packageName, toNumber(row.amountCents)]));
    const packageNames = new Set([...packages.map((row) => row.packageName), ...receivedOfPackage.keys()]);
    const salesOfPackage = new Map(packages.map((row) => [row.packageName, toSales(row)]));
    const byAmount = <TRow, TKey extends keyof TRow>(rows: TRow[], key: TKey): TRow[] => rows.sort((left, right) => toNumber(right[key]) - toNumber(left[key]));

    return {
      period: { from: params.from, to: params.to },
      groupBy: params.groupBy,
      sales: toSales(sales[0]),
      received: {
        totalCents: byMethod.reduce((total, row) => total + toNumber(row.amountCents), 0),
        byMethod: byAmount(byMethod.map((row) => ({ method: row.method, amountCents: toNumber(row.amountCents), count: toNumber(row.count) })), 'amountCents'),
      },
      refunds: {
        stayCents: refundsByBucket.reduce((total, row) => total + toNumber(row.amountCents), 0),
        stayCount: refundsByBucket.reduce((total, row) => total + toNumber(row.count), 0),
        chargebackCount: toNumber(chargebacks[0]?.count),
      },
      lost: { count: toNumber(lost[0]?.count), netCents: toNumber(lost[0]?.netCents) },
      securityDeposits: {
        receivedCents: toNumber(deposits[0]?.amountCents), refundedCents: toNumber(depositRefunds[0]?.amountCents),
        retainedCents: toNumber(retained[0]?.amountCents), heldCents: summary.securityDeposits.heldCents,
      },
      receivable: { pendingCents: summary.receivable.pendingCents, balanceToChargeCents: summary.receivable.balanceToChargeCents },
      rows: [...rowsByBucket.values()].sort((left, right) => left.bucket.localeCompare(right.bucket)),
      coupons: byAmount(coupons.map((row) => ({ code: row.code, count: toNumber(row.count), grossCents: toNumber(row.grossCents), discountCents: toNumber(row.discountCents), netCents: toNumber(row.netCents) })), 'discountCents'),
      offers: byAmount(offers.map((row) => ({ name: row.name ?? '', count: toNumber(row.count), discountCents: toNumber(row.discountCents) })), 'discountCents'),
      packages: byAmount([...packageNames].map((name) => ({ packageName: name, ...(salesOfPackage.get(name) ?? toSales(undefined)), receivedCents: receivedOfPackage.get(name) ?? 0 })), 'netCents'),
    };
  }

  private async timeZoneOf(tenantId: string): Promise<string> {
    const [tenant] = await this.dependencies.database.select({ timezone: tenants.timezone }).from(tenants).where(eq(tenants.id, tenantId));
    if (!tenant) throw new NotFoundError('Empresa');
    return tenant.timezone;
  }
}
