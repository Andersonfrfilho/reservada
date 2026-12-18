// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, asc, eq, gte, isNull, ne, or, sql } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { advanceOrders, reservationCompanions, reservations, visitRequests } from '@/infra/database/schema';
import { PANEL_LINK } from '@/modules/notification/staffNotification.constant';
import { addDaysToIso } from '@/shared/time/dates';

import { createLogger } from '@/shared/logging/logger';

import { GOOGLE_ENTITY, type GoogleEntityType } from './googleCalendar.constant';
import { buildOrderEvents, buildReservationEvents, buildVisitEvents, type CalendarEventDraft, type EventOptions } from './googleCalendarEvents';

export type EntityRef = { readonly entityType: GoogleEntityType; readonly entityId: string };

// Every event an entity wants today, whatever the person's kinds (the caller filters). A missing or closed entity wants none, so its old events are removed.
export async function loadDesiredEvents(params: { readonly database: Database; readonly tenantId: string; readonly timeZone: string; readonly panelOrigin: string } & EntityRef): Promise<CalendarEventDraft[]> {
  const { database, tenantId, entityId } = params;
  const linkOf = (path: (code: string) => string): EventOptions['link'] => (code) => `${params.panelOrigin}/painel${path(code)}`;
  if (params.entityType === GOOGLE_ENTITY.RESERVATION) {
    const [row] = await database.select().from(reservations).where(and(eq(reservations.tenantId, tenantId), eq(reservations.id, entityId)));
    if (!row) return [];
    const companions = await database.select({ id: reservationCompanions.id, name: reservationCompanions.name, birthDate: reservationCompanions.birthDate }).from(reservationCompanions).where(eq(reservationCompanions.reservationId, entityId));
    return buildReservationEvents({
      code: row.code, kind: row.kind, requestType: row.requestType, status: row.status, guestName: row.guestName, packageName: row.packageName, guests: row.guests, checkIn: row.checkIn, checkOut: row.checkOut,
      reservedTime: row.reservedTime, occasionKind: row.occasionKind, occasionNote: row.occasionNote, bookerBirthDate: row.bookerBirthDate, companions,
    }, { timeZone: params.timeZone, link: linkOf(PANEL_LINK.RESERVATION) });
  }
  if (params.entityType === GOOGLE_ENTITY.ORDER) {
    const [row] = await database.select().from(advanceOrders).where(and(eq(advanceOrders.tenantId, tenantId), eq(advanceOrders.id, entityId)));
    return row ? buildOrderEvents({ code: row.code, status: row.status, customerName: row.customerName, scheduledFor: row.scheduledFor, scheduledTime: row.scheduledTime, people: row.people }, { timeZone: params.timeZone, link: linkOf(PANEL_LINK.ORDER) }) : [];
  }
  const [row] = await database.select().from(visitRequests).where(and(eq(visitRequests.tenantId, tenantId), eq(visitRequests.id, entityId)));
  return row ? buildVisitEvents({ code: row.code, status: row.status, guestName: row.guestName, visitDate: row.visitDate, visitTime: row.visitTime }, { timeZone: params.timeZone, link: linkOf(PANEL_LINK.VISIT) }) : [];
}

const logger = createLogger('google-calendar');
const BACKFILL_LIMIT = 3000;

// What a full reconcile covers: everything still ahead (a day of margin behind) of the company. Entities that already have events are added by the caller, so a closed one is cleaned.
export async function listUpcomingEntities(params: { readonly database: Database; readonly tenantId: string; readonly today: string }): Promise<EntityRef[]> {
  const { database, tenantId } = params;
  const since = addDaysToIso({ isoDate: params.today, days: -1 });
  const [stays, orders, visits] = await Promise.all([
    database.select({ id: reservations.id }).from(reservations).where(and(eq(reservations.tenantId, tenantId), eq(reservations.status, 'confirmed'), eq(reservations.requestType, 'reservation'), gte(sql`coalesce(${reservations.checkOut}, ${reservations.checkIn})`, since))).orderBy(asc(reservations.checkIn)).limit(BACKFILL_LIMIT),
    database.select({ id: advanceOrders.id }).from(advanceOrders).where(and(eq(advanceOrders.tenantId, tenantId), ne(advanceOrders.status, 'cancelled'), gte(advanceOrders.scheduledFor, since))).orderBy(asc(advanceOrders.scheduledFor)).limit(BACKFILL_LIMIT),
    database.select({ id: visitRequests.id }).from(visitRequests).where(and(eq(visitRequests.tenantId, tenantId), ne(visitRequests.status, 'declined'), or(gte(visitRequests.visitDate, since), isNull(visitRequests.visitDate)))).orderBy(asc(visitRequests.visitDate)).limit(BACKFILL_LIMIT),
  ]);
  // The nearest dates come first; beyond the limit the daily reconcile keeps moving forward as dates pass.
  if (Math.max(stays.length, orders.length, visits.length) >= BACKFILL_LIMIT) logger.warn('google calendar backfill hit its limit', { tenantId });
  return [
    ...stays.map((row) => ({ entityType: GOOGLE_ENTITY.RESERVATION, entityId: row.id })),
    ...orders.map((row) => ({ entityType: GOOGLE_ENTITY.ORDER, entityId: row.id })),
    ...visits.map((row) => ({ entityType: GOOGLE_ENTITY.VISIT, entityId: row.id })),
  ];
}
