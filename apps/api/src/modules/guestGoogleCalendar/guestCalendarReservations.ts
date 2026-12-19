// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { products } from '@adatechnology/catalog-module';
import { and, asc, eq, gte, inArray, sql } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { reservations } from '@/infra/database/schema';
import { readPackageDetails } from '@/modules/catalog/packageDetails.schema';
import { findMailAddress } from '@/modules/mail/mailAddress';
import { formatMailAddress, placeUrlOf } from '@/modules/mail/mailLayout';
import type { Tenant } from '@/modules/tenants/tenants.service';
import { createLogger } from '@/shared/logging/logger';
import { addDaysToIso } from '@/shared/time/dates';

import { buildGuestReservationEvent, type GuestEventDraft } from './guestCalendarEvents';
import { GUEST_ACCOUNT_PAGE_PATH, GUEST_EVENT_LIVE_STATUSES } from './guestGoogleCalendar.constant';

const logger = createLogger('guest-google-calendar');
const BACKFILL_LIMIT = 500;

export type GuestCalendarScope = { readonly database: Database; readonly tenantId: string; readonly guestAccountId: string };

// The company's own address and map link, read once per reconcile run.
export async function loadGuestPlace(params: { readonly database: Database; readonly tenant: Pick<Tenant, 'id' | 'siteSettings'> }): Promise<{ readonly address: string | undefined; readonly mapsUrl: string | undefined }> {
  const profile = await findMailAddress({ database: params.database, tenantId: params.tenant.id });
  const address = profile ? formatMailAddress(profile) : '';
  return { address: address || undefined, mapsUrl: placeUrlOf(params.tenant.siteSettings.location) };
}

// The event this guest's reservation wants today. The query carries company AND guest account: a reservation of anyone else never matches (BOLA), and so wants no event.
export async function loadGuestEvent(params: GuestCalendarScope & {
  readonly reservationId: string; readonly tenant: Pick<Tenant, 'name' | 'timezone'>; readonly siteUrl: (path: string) => string;
  readonly place: { readonly address: string | undefined; readonly mapsUrl: string | undefined };
}): Promise<GuestEventDraft | undefined> {
  const [row] = await params.database.select().from(reservations)
    .where(and(eq(reservations.id, params.reservationId), eq(reservations.tenantId, params.tenantId), eq(reservations.guestAccountId, params.guestAccountId)));
  if (!row) return undefined;
  const times = await packageTimesOf({ database: params.database, tenantId: params.tenantId, packageId: row.packageId, kind: row.kind });
  return buildGuestReservationEvent({
    code: row.code, kind: row.kind, requestType: row.requestType, status: row.status, packageName: row.packageName, guests: row.guests,
    checkIn: row.checkIn, checkOut: row.checkOut, reservedTime: row.reservedTime, ...times,
  }, { companyName: params.tenant.name, timeZone: params.tenant.timezone, reservationLink: params.siteUrl(`${GUEST_ACCOUNT_PAGE_PATH}?reserva=${encodeURIComponent(row.code)}`), ...params.place });
}

async function packageTimesOf(params: { readonly database: Database; readonly tenantId: string; readonly packageId: string | null; readonly kind: string }): Promise<{ readonly startTime: string | null; readonly endTime: string | null }> {
  const none = { startTime: null, endTime: null };
  if (!params.packageId || params.kind === 'restaurant') return none;
  const [product] = await params.database.select({ attributes: products.attributes }).from(products).where(and(eq(products.companyId, params.tenantId), eq(products.id, params.packageId)));
  const { booking } = readPackageDetails(product?.attributes?.['details']);
  return params.kind === 'event' ? { startTime: booking.eventStartTime, endTime: booking.eventEndTime } : { startTime: booking.checkInTime, endTime: booking.checkOutTime };
}

// What a full reconcile covers: this guest's open reservations still ahead (a day of margin behind). Events already sent are added by the caller, so a closed one is cleaned.
export async function listUpcomingGuestReservations(params: GuestCalendarScope & { readonly today: string }): Promise<string[]> {
  const since = addDaysToIso({ isoDate: params.today, days: -1 });
  const rows = await params.database.select({ id: reservations.id }).from(reservations)
    .where(and(eq(reservations.tenantId, params.tenantId), eq(reservations.guestAccountId, params.guestAccountId), eq(reservations.requestType, 'reservation'), inArray(reservations.status, [...GUEST_EVENT_LIVE_STATUSES]), gte(sql`coalesce(${reservations.checkOut}, ${reservations.checkIn})`, since)))
    .orderBy(asc(reservations.checkIn)).limit(BACKFILL_LIMIT);
  if (rows.length >= BACKFILL_LIMIT) logger.warn('guest google calendar backfill hit its limit', { tenantId: params.tenantId });
  return rows.map((row) => row.id);
}
