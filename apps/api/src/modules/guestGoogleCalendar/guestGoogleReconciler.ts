// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq, sql } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { guestGoogleConnections, guestGoogleEvents } from '@/infra/database/schema';
import { GOOGLE_CALENDAR_NAME_PREFIX } from '@/modules/googleCalendar/googleCalendar.constant';
import type { GoogleCalendarPort } from '@/modules/googleCalendar/googleCalendar.port';
import { googleEventId } from '@/modules/googleCalendar/googleCalendarEvents';
import type { Tenant } from '@/modules/tenants/tenants.service';

import { guestContentHashOf } from './guestCalendarEvents';
import { listUpcomingGuestReservations, loadGuestEvent, loadGuestPlace } from './guestCalendarReservations';
import { GUEST_EVENT_KEY } from './guestGoogleCalendar.constant';

export type GuestConnectionRow = typeof guestGoogleConnections.$inferSelect;
export type GuestReconcilerDependencies = {
  readonly database: Database;
  readonly port: () => GoogleCalendarPort;
  readonly loadTenant: (tenantId: string) => Promise<Pick<Tenant, 'id' | 'name' | 'timezone' | 'siteSettings'>>;
  readonly siteUrl: (path: string) => string;
  readonly now: () => Date;
};

// Reads the guest's reservations and makes the calendar match: create, update or delete one event per reservation. Same hash = no call; the event id is derived, so a repeat never duplicates.
export class GuestGoogleReconciler {
  constructor(private readonly dependencies: GuestReconcilerDependencies) {}

  private get database(): Database {
    return this.dependencies.database;
  }

  // The dedicated calendar is created once; two workers racing leave one calendar (the loser deletes its own).
  async ensureCalendar(params: { readonly connection: GuestConnectionRow; readonly refreshToken: string }): Promise<string> {
    const { connection, refreshToken } = params;
    if (connection.calendarId) return connection.calendarId;
    const tenant = await this.dependencies.loadTenant(connection.tenantId);
    const port = this.dependencies.port();
    const created = await port.createCalendar({ refreshToken, name: `${GOOGLE_CALENDAR_NAME_PREFIX}${tenant.name}`, timeZone: tenant.timezone });
    const [saved] = await this.database.update(guestGoogleConnections).set({ calendarId: created.calendarId, updatedAt: this.dependencies.now() })
      .where(and(eq(guestGoogleConnections.id, connection.id), sql`${guestGoogleConnections.calendarId} IS NULL`)).returning({ calendarId: guestGoogleConnections.calendarId });
    if (saved) return created.calendarId;
    await port.deleteCalendar({ refreshToken, calendarId: created.calendarId }).catch(() => undefined);
    const [current] = await this.database.select({ calendarId: guestGoogleConnections.calendarId }).from(guestGoogleConnections).where(eq(guestGoogleConnections.id, connection.id));
    return current?.calendarId ?? created.calendarId;
  }

  // Every reservation that wants an event, plus the ones that already have one (so a closed or deleted one is cleaned).
  async reservationsToCheck(connection: GuestConnectionRow): Promise<string[]> {
    const tenant = await this.dependencies.loadTenant(connection.tenantId);
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: tenant.timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(this.dependencies.now());
    const upcoming = await listUpcomingGuestReservations({ database: this.database, tenantId: connection.tenantId, guestAccountId: connection.guestAccountId, today });
    const known = await this.database.select({ reservationId: guestGoogleEvents.reservationId }).from(guestGoogleEvents).where(eq(guestGoogleEvents.connectionId, connection.id));
    return [...new Set([...upcoming, ...known.map((row) => row.reservationId)])];
  }

  async reconcile(params: { readonly connection: GuestConnectionRow; readonly refreshToken: string; readonly calendarId: string; readonly reservationId: string }): Promise<void> {
    const { connection, refreshToken, calendarId, reservationId } = params;
    const tenant = await this.dependencies.loadTenant(connection.tenantId);
    const place = await loadGuestPlace({ database: this.database, tenant });
    const desired = await loadGuestEvent({ database: this.database, tenantId: connection.tenantId, guestAccountId: connection.guestAccountId, reservationId, tenant, siteUrl: this.dependencies.siteUrl, place });
    const [existing] = await this.database.select().from(guestGoogleEvents).where(and(eq(guestGoogleEvents.connectionId, connection.id), eq(guestGoogleEvents.reservationId, reservationId)));
    const eventId = googleEventId({ connectionId: connection.id, key: GUEST_EVENT_KEY, entityId: reservationId });
    const port = this.dependencies.port();
    if (!desired) {
      if (!existing) return;
      await port.deleteEvent({ refreshToken, calendarId, eventId });
      await this.database.delete(guestGoogleEvents).where(and(eq(guestGoogleEvents.connectionId, connection.id), eq(guestGoogleEvents.reservationId, reservationId)));
      return;
    }
    const hash = guestContentHashOf(desired);
    if (existing?.contentHash === hash) return;
    await port.upsertEvent({ refreshToken, calendarId, eventId, event: desired });
    await this.database.insert(guestGoogleEvents).values({ connectionId: connection.id, reservationId, contentHash: hash })
      .onConflictDoUpdate({ target: [guestGoogleEvents.connectionId, guestGoogleEvents.reservationId], set: { contentHash: hash, updatedAt: this.dependencies.now() } });
  }
}
