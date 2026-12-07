// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { products } from '@adatechnology/catalog-module';
import { sessions } from '@adatechnology/meta-whatsapp-module';
import { and, asc, count, desc, eq, inArray, max, min, sql, type SQL } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { advanceOrderItems, advanceOrders, contacts, reservations } from '@/infra/database/schema';
import { countBillableUnits } from '@/modules/dashboard/dashboard.service';
import { LIVE_RESERVATION_STATUSES } from '@/modules/reservations/reservation.types';
import { buildOrderBy, type SortParams } from '@/shared/http/listQuery';
import { dateColumnInRange, type DateRangeFilter } from '@/shared/time/dateRangeQuery';
import { canonicalPhoneSql } from '@/shared/text/formatters';

export type RecordScope = { readonly database: Database; readonly tenantId: string; readonly phones: readonly string[] };
type Page = { readonly page: number; readonly perPage: number };

const BILLABLE_KINDS = ['lodging', 'event'];
const ITEM_SUMMARY_LIMIT = 3;
const COUNTED_ORDER_STATUSES = ['pending', 'confirmed', 'delivered'];
const VALUED_ORDER_STATUSES = ['confirmed', 'delivered'];

function estimateCents(row: { readonly kind: string; readonly checkIn: string; readonly checkOut: string | null; readonly priceCents: number | null; readonly requestType: string }): number | null {
  if (row.requestType !== 'reservation' || !BILLABLE_KINDS.includes(row.kind) || row.priceCents === null) return null;
  return row.priceCents * countBillableUnits(row);
}

const reservationOwn = (scope: RecordScope): SQL | undefined => and(eq(reservations.tenantId, scope.tenantId), inArray(canonicalPhoneSql(reservations.guestPhone), [...scope.phones]));
const orderOwn = (scope: RecordScope): SQL | undefined => and(eq(advanceOrders.tenantId, scope.tenantId), inArray(canonicalPhoneSql(contacts.phone), [...scope.phones]));
const sessionOwn = (scope: RecordScope): SQL | undefined => and(eq(sessions.companyId, scope.tenantId), inArray(canonicalPhoneSql(sessions.whatsappNumber), [...scope.phones]));

// Everything the summary card shows, in three aggregate queries (one per source), never one per row.
export async function summarizeRecord(scope: RecordScope) {
  const [stays, orderTotals, sessionTotals] = await Promise.all([
    scope.database.select({
      kind: reservations.kind, checkIn: reservations.checkIn, checkOut: reservations.checkOut, status: reservations.status, requestType: reservations.requestType,
      createdAt: reservations.createdAt, priceCents: products.priceInCents,
    }).from(reservations).leftJoin(products, eq(products.id, reservations.packageId)).where(reservationOwn(scope)),
    scope.database.select({
      orders: count(), valued: sql<number>`coalesce(sum(${advanceOrders.totalCents}) filter (where ${inArray(advanceOrders.status, VALUED_ORDER_STATUSES)}), 0)::int`,
      firstAt: min(advanceOrders.createdAt),
    }).from(advanceOrders).innerJoin(contacts, eq(contacts.id, advanceOrders.contactId)).where(and(orderOwn(scope), inArray(advanceOrders.status, COUNTED_ORDER_STATUSES))),
    scope.database.select({ firstAt: min(sessions.createdAt), lastAt: max(sessions.lastActivity) }).from(sessions).where(sessionOwn(scope)),
  ]);
  const confirmed = stays.filter((row) => LIVE_RESERVATION_STATUSES.some((status) => status === row.status));
  const estimates = confirmed.map(estimateCents);
  const reservationCents = estimates.reduce<number>((sum, value) => sum + (value ?? 0), 0);
  const instants = [...stays.map((row) => row.createdAt), orderTotals[0]?.firstAt, sessionTotals[0]?.firstAt, sessionTotals[0]?.lastAt].filter((value): value is Date => value instanceof Date);
  return {
    stays: confirmed.filter((row) => row.kind === 'lodging' && row.requestType === 'reservation').length,
    reservations: stays.filter((row) => row.requestType === 'reservation').length,
    orders: orderTotals[0]?.orders ?? 0,
    estimatedCents: reservationCents + (orderTotals[0]?.valued ?? 0),
    withoutPrice: estimates.filter((value, index) => value === null && BILLABLE_KINDS.includes(confirmed[index]?.kind ?? '')).length,
    firstContactAt: instants.length > 0 ? new Date(Math.min(...instants.map((value) => value.getTime()))).toISOString() : null,
    lastContactAt: sessionTotals[0]?.lastAt?.toISOString() ?? (instants.length > 0 ? new Date(Math.max(...instants.map((value) => value.getTime()))).toISOString() : null),
  };
}

export type ReservationTabParams = SortParams & DateRangeFilter & Page & { readonly status?: readonly string[] | undefined; readonly kind?: readonly string[] | undefined };

export async function listRecordReservations(scope: RecordScope, params: ReservationTabParams) {
  const where = and(reservationOwn(scope), params.status?.length ? inArray(reservations.status, [...params.status]) : undefined,
    params.kind?.length ? inArray(reservations.kind, [...params.kind]) : undefined, ...dateColumnInRange(reservations.checkIn, params));
  const [rows, [counted]] = await Promise.all([
    scope.database.select({
      id: reservations.id, code: reservations.code, kind: reservations.kind, requestType: reservations.requestType, packageName: reservations.packageName,
      checkIn: reservations.checkIn, checkOut: reservations.checkOut, guests: reservations.guests, status: reservations.status, priceCents: products.priceInCents,
      companyTradeName: reservations.billingTradeName,
    }).from(reservations).leftJoin(products, eq(products.id, reservations.packageId)).where(where)
      .orderBy(...buildOrderBy({ ...params, columns: { code: reservations.code, kind: reservations.kind, checkIn: reservations.checkIn, guests: reservations.guests, status: reservations.status }, fallback: [desc(reservations.checkIn), asc(reservations.id)] }))
      .limit(params.perPage).offset((params.page - 1) * params.perPage),
    scope.database.select({ total: count() }).from(reservations).where(where),
  ]);
  return { rows: rows.map(({ priceCents, ...row }) => ({ ...row, estimatedCents: estimateCents({ ...row, priceCents }) })), total: counted?.total ?? 0 };
}

export type OrderTabParams = SortParams & DateRangeFilter & Page & { readonly status?: readonly string[] | undefined; readonly channel?: readonly string[] | undefined };

export async function listRecordOrders(scope: RecordScope, params: OrderTabParams) {
  const where = and(orderOwn(scope), params.status?.length ? inArray(advanceOrders.status, [...params.status]) : undefined,
    params.channel?.length ? inArray(advanceOrders.channel, [...params.channel]) : undefined, ...dateColumnInRange(advanceOrders.scheduledFor, params));
  const [rows, [counted]] = await Promise.all([
    scope.database.select({
      id: advanceOrders.id, code: advanceOrders.code, scheduledFor: advanceOrders.scheduledFor, scheduledTime: advanceOrders.scheduledTime,
      channel: advanceOrders.channel, status: advanceOrders.status, totalCents: advanceOrders.totalCents,
    }).from(advanceOrders).innerJoin(contacts, eq(contacts.id, advanceOrders.contactId)).where(where)
      .orderBy(...buildOrderBy({ ...params, columns: { code: advanceOrders.code, scheduledFor: advanceOrders.scheduledFor, channel: advanceOrders.channel, status: advanceOrders.status, totalCents: advanceOrders.totalCents }, fallback: [desc(advanceOrders.scheduledFor), asc(advanceOrders.id)] }))
      .limit(params.perPage).offset((params.page - 1) * params.perPage),
    scope.database.select({ total: count() }).from(advanceOrders).innerJoin(contacts, eq(contacts.id, advanceOrders.contactId)).where(where),
  ]);
  const items = rows.length === 0 ? [] : await scope.database.select({ orderId: advanceOrderItems.orderId, name: advanceOrderItems.name, quantity: advanceOrderItems.quantity })
    .from(advanceOrderItems).where(inArray(advanceOrderItems.orderId, rows.map((row) => row.id))).orderBy(asc(advanceOrderItems.name));
  const summaryOf = (orderId: string): string => {
    const own = items.filter((item) => item.orderId === orderId);
    const shown = own.slice(0, ITEM_SUMMARY_LIMIT).map((item) => `${item.quantity}× ${item.name}`).join(', ');
    return own.length > ITEM_SUMMARY_LIMIT ? `${shown} e mais ${own.length - ITEM_SUMMARY_LIMIT}` : shown;
  };
  return { rows: rows.map((row) => ({ ...row, itemsSummary: summaryOf(row.id) })), total: counted?.total ?? 0 };
}

export type ConversationTabParams = { readonly sortDirection?: 'asc' | 'desc' | undefined; readonly mode?: readonly string[] | undefined } & Page;

export async function listRecordConversations(scope: RecordScope, params: ConversationTabParams) {
  const where = and(sessionOwn(scope), params.mode?.length ? inArray(sessions.mode, [...params.mode]) : undefined);
  const order = params.sortDirection === 'asc' ? asc(sessions.lastActivity) : desc(sessions.lastActivity);
  const [rows, [counted]] = await Promise.all([
    scope.database.select({ id: sessions.id, mode: sessions.mode, lastActivity: sessions.lastActivity }).from(sessions).where(where).orderBy(order, asc(sessions.id))
      .limit(params.perPage).offset((params.page - 1) * params.perPage),
    scope.database.select({ total: count() }).from(sessions).where(where),
  ]);
  return { rows: rows.map((row) => ({ id: row.id, mode: row.mode === 'human' ? 'human' : 'bot', lastActivity: row.lastActivity.toISOString() })), total: counted?.total ?? 0 };
}
