// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { products } from '@adatechnology/catalog-module';
import { users } from '@adatechnology/user-module/schema';
import { and, asc, count, desc, eq, gte, inArray, lte, sql, type SQL } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { advanceOrders, auditEvents, reservations } from '@/infra/database/schema';
import type { PackagesService } from '@/modules/catalog/packages.service';
import type { ReservationsService } from '@/modules/reservations/reservations.service';
import type { ConversationsService } from '@/modules/whatsapp/conversations.service';
import { LIVE_RESERVATION_STATUSES } from '@/modules/reservations/reservation.types';
import { addDaysToIso } from '@/shared/time/dates';

import {
  HANDOFF_LIST_LIMIT, OCCUPANCY_WINDOW_DAYS, RECENT_ACTIVITY_LIMIT, WAITING_LIST_LIMIT,
  type AgendaSummary, type CountWithPending, type EstimatedValue, type HandoffSummary, type OccupancySummary, type RecentActivity, type WaitingSummary,
} from './dashboard.types';

const HELD_STATUSES = ['pending', 'confirmed'];
const MILLISECONDS_PER_DAY = 86_400_000;

type TenantScope = { readonly tenantId: string };
type Period = { readonly from: string; readonly to: string };

function daysBetween(params: { readonly from: string; readonly to: string }): number {
  return Math.round((Date.parse(`${params.to}T00:00:00Z`) - Date.parse(`${params.from}T00:00:00Z`)) / MILLISECONDS_PER_DAY);
}

// Lodging bills nights (check-out day is free); an event or a one-day booking counts its days, at least one.
export function countBillableUnits(params: { readonly kind: string; readonly checkIn: string; readonly checkOut: string | null }): number {
  if (params.checkOut === null) return 1;
  const span = daysBetween({ from: params.checkIn, to: params.checkOut });
  return Math.max(params.kind === 'event' ? span + 1 : span, 1);
}

export class DashboardService {
  constructor(
    private readonly database: Database,
    private readonly dependencies: { readonly packages: PackagesService; readonly reservations: ReservationsService; readonly conversations: ConversationsService },
  ) {}

  async agenda(params: TenantScope & { readonly today: string }): Promise<AgendaSummary> {
    const heldToday = and(eq(reservations.tenantId, params.tenantId), inArray(reservations.status, [...HELD_STATUSES, 'awaiting_payment', 'payment_confirming']));
    const matches = (condition: SQL) => sql<CountWithPending>`json_build_object(
      'total', count(*) filter (where ${condition}), 'pending', count(*) filter (where ${condition} and ${reservations.status} = 'pending'))`;
    const isCheckIn = sql`${reservations.kind} in ('lodging', 'event') and ${reservations.checkIn} = ${params.today}`;
    const isCheckOut = sql`${reservations.kind} = 'lodging' and ${reservations.checkOut} = ${params.today}`;
    const isTable = sql`${reservations.kind} = 'restaurant' and ${reservations.checkIn} = ${params.today}`;
    const [row] = await this.database.select({
      checkIns: matches(isCheckIn), checkOuts: matches(isCheckOut), tableBookings: matches(isTable),
    }).from(reservations).where(heldToday);
    const empty = { total: 0, pending: 0 };
    return { checkIns: row?.checkIns ?? empty, checkOuts: row?.checkOuts ?? empty, tableBookings: row?.tableBookings ?? empty };
  }

  async advanceOrdersToday(params: TenantScope & { readonly today: string }): Promise<CountWithPending> {
    const [row] = await this.database.select({
      total: count(), pending: sql<number>`count(*) filter (where ${advanceOrders.status} = 'pending')::int`,
    }).from(advanceOrders).where(and(eq(advanceOrders.tenantId, params.tenantId), eq(advanceOrders.scheduledFor, params.today), inArray(advanceOrders.status, HELD_STATUSES)));
    return { total: row?.total ?? 0, pending: row?.pending ?? 0 };
  }

  // Oldest first: the request that has waited longest is the one to answer next.
  async waiting(params: TenantScope): Promise<WaitingSummary> {
    const isPending = and(eq(reservations.tenantId, params.tenantId), eq(reservations.status, 'pending'));
    const [totals] = await this.database.select({
      total: count(), quotes: sql<number>`count(*) filter (where ${reservations.requestType} = 'quote')::int`,
    }).from(reservations).where(isPending);
    const rows = await this.database.select().from(reservations).where(isPending).orderBy(asc(reservations.createdAt)).limit(WAITING_LIST_LIMIT);
    return {
      pendingTotal: totals?.total ?? 0,
      quoteTotal: totals?.quotes ?? 0,
      items: rows.map((row) => ({
        id: row.id, code: row.code, guestName: row.guestName, kind: row.kind, requestType: row.requestType, packageName: row.packageName,
        checkIn: row.checkIn, checkOut: row.checkOut, guests: row.guests, createdAt: row.createdAt.toISOString(),
      })),
    };
  }

  async handoff(params: TenantScope): Promise<HandoffSummary> {
    const waiting = await this.dependencies.conversations.list({ tenantId: params.tenantId, waitingHuman: true });
    return {
      total: waiting.length,
      items: waiting.slice(0, HANDOFF_LIST_LIMIT).map((conversation) => ({ id: conversation.id, clientName: conversation.clientName ?? null, lastAt: conversation.lastAt })),
    };
  }

  // Confirmed reservations only hold dates. One package list and one range query, folded into days per package.
  async occupancy(params: TenantScope & { readonly today: string }): Promise<OccupancySummary> {
    const to = addDaysToIso({ isoDate: params.today, days: OCCUPANCY_WINDOW_DAYS });
    const [packages, ranges] = await Promise.all([
      this.dependencies.packages.list({ tenantId: params.tenantId, onlyActive: true }),
      this.dependencies.reservations.listBookedRanges({ tenantId: params.tenantId, from: params.today, to }),
    ]);
    const heldDays = new Map<string, Set<string>>();
    for (const range of ranges) {
      const days = heldDays.get(range.packageId) ?? new Set<string>();
      for (let day = range.from < params.today ? params.today : range.from; day < range.to && day < to; day = addDaysToIso({ isoDate: day, days: 1 })) days.add(day);
      heldDays.set(range.packageId, days);
    }
    const rows = packages.map((item) => {
      const occupiedDays = heldDays.get(item.id)?.size ?? 0;
      return { packageId: item.id, packageName: item.name, category: item.category, occupiedDays, percent: Math.round((occupiedDays / OCCUPANCY_WINDOW_DAYS) * 100) };
    });
    const averagePercent = rows.length === 0 ? 0 : Math.round(rows.reduce((sum, row) => sum + row.percent, 0) / rows.length);
    return { from: params.today, to, days: OCCUPANCY_WINDOW_DAYS, averagePercent, rows };
  }

  // List price x nights of live (confirmed or approved and waiting to clear) stays and events that start in the period; "on request" packages count as unpriced, never as zero.
  async estimatedValue(params: TenantScope & { readonly period: Period }): Promise<EstimatedValue> {
    const rows = await this.database.select({
      kind: reservations.kind, checkIn: reservations.checkIn, checkOut: reservations.checkOut, priceCents: products.priceInCents,
    }).from(reservations).leftJoin(products, eq(products.id, reservations.packageId)).where(and(
      eq(reservations.tenantId, params.tenantId), inArray(reservations.status, [...LIVE_RESERVATION_STATUSES]), inArray(reservations.kind, ['lodging', 'event']),
      gte(reservations.checkIn, params.period.from), lte(reservations.checkIn, params.period.to),
    ));
    let cents = 0;
    let withoutPrice = 0;
    for (const row of rows) {
      if (row.priceCents === null) withoutPrice += 1;
      else cents += row.priceCents * countBillableUnits(row);
    }
    return { cents, reservations: rows.length, withoutPrice };
  }

  async recent(params: TenantScope): Promise<RecentActivity[]> {
    const rows = await this.database.select({ event: auditEvents, actorName: users.name }).from(auditEvents)
      .leftJoin(users, eq(users.id, auditEvents.actorId)).where(eq(auditEvents.tenantId, params.tenantId))
      .orderBy(desc(auditEvents.createdAt)).limit(RECENT_ACTIVITY_LIMIT);
    return rows.map(({ event, actorName }) => ({
      id: event.id, action: event.action, actorName, targetKind: event.targetKind, targetId: event.targetId, createdAt: event.createdAt.toISOString(),
    }));
  }
}
