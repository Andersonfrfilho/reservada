// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHolidayCalendar, type HolidayCalendar } from '@adatechnology/holidays';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { blockedDates, bookableResources, packageResources, reservationResourceClaims, reservations } from '@/infra/database/schema';
import type { PackagesService } from '@/modules/catalog/packages.service';
import type { HolidayCalendarProvider } from '@/modules/holidays/holidayCalendar.provider';
import { addDaysToIso } from '@/shared/time/dates';
import { occasionOf } from '@/shared/time/holidays';

import { DATE_HOLDING_STATUSES, type ReservationChannel, type ReservationStatus } from './reservation.types';
import type {
  ReservationTimelineView, TimelineBlockView, TimelineMarkerView, TimelineReservationView, TimelineResourceView,
} from './reservationTimeline.types';

const BLOCK_MODE_CLOSED = 'closed';

type LinkRow = { readonly packageId: string; readonly resourceId: string };

// Rows of the agenda: every bookable space, plus each package that occupies only itself (no linked space).
function buildResources(params: {
  readonly spaces: readonly { readonly id: string; readonly name: string }[];
  readonly links: readonly LinkRow[];
  readonly packages: readonly { readonly id: string; readonly name: string }[];
}): TimelineResourceView[] {
  const linkedPackageIds = new Set(params.links.map((link) => link.packageId));
  const spaceRows = params.spaces.map((space) => ({ id: space.id, label: space.name }));
  const packageRows = params.packages.filter((item) => !linkedPackageIds.has(item.id)).map((item) => ({ id: item.id, label: item.name }));
  return [...spaceRows, ...packageRows];
}

// A block closes the rows of its packages (all rows when it names none).
function spreadBlocks(params: {
  readonly rows: readonly { readonly id: string; readonly label: string; readonly startsOn: string; readonly endsOn: string; readonly packageIds: readonly string[] }[];
  readonly links: readonly LinkRow[];
  readonly resourceIds: readonly string[];
}): TimelineBlockView[] {
  const known = new Set(params.resourceIds);
  return params.rows.flatMap((row) => {
    const targets = row.packageIds.length === 0
      ? [...params.resourceIds]
      : row.packageIds.flatMap((packageId) => {
        const linked = params.links.filter((link) => link.packageId === packageId).map((link) => link.resourceId);
        return linked.length > 0 ? linked : [packageId];
      });
    return [...new Set(targets)].filter((resourceId) => known.has(resourceId)).map((resourceId) => ({
      id: `${row.id}:${resourceId}`, resourceId, label: row.label, start: row.startsOn, end: addDaysToIso({ isoDate: row.endsOn, days: 1 }),
    }));
  });
}

function buildMarkers(params: { readonly from: string; readonly to: string; readonly calendar: Pick<HolidayCalendar, 'holidayOn'> }): TimelineMarkerView[] {
  const markers: TimelineMarkerView[] = [];
  for (let day = params.from; day < params.to; day = addDaysToIso({ isoDate: day, days: 1 })) {
    const { holiday } = occasionOf({ isoDate: day, calendar: params.calendar });
    if (holiday) markers.push({ date: day, kind: 'holiday', label: holiday });
  }
  return markers;
}

// Panel agenda (spec 007, T1.8): who holds which space on which days, read from the day claims the database keeps for
// holds and confirmed reservations, so the grid shows exactly what blocks a new booking.
export class ReservationTimelineService {
  constructor(
    private readonly database: Database,
    private readonly packagesService: Pick<PackagesService, 'list'>,
    // Holidays of the company (national + municipal); the national calendar alone when absent.
    private readonly holidayCalendars?: Pick<HolidayCalendarProvider, 'calendarForRange'>,
  ) {}

  // `from` inclusive, `to` exclusive.
  async timeline(params: { readonly tenantId: string; readonly from: string; readonly to: string }): Promise<ReservationTimelineView> {
    const { tenantId, from, to } = params;
    const [spaces, links, packages, claims, blocked, calendar] = await Promise.all([
      this.database.select({ id: bookableResources.id, name: bookableResources.name }).from(bookableResources)
        .where(eq(bookableResources.tenantId, tenantId)).orderBy(asc(bookableResources.name)),
      this.database.select({ packageId: packageResources.packageId, resourceId: packageResources.resourceId }).from(packageResources)
        .where(eq(packageResources.tenantId, tenantId)),
      this.packagesService.list({ tenantId, onlyActive: true }),
      this.listClaims({ tenantId, from, to }),
      this.database.select({ id: blockedDates.id, label: blockedDates.label, startsOn: blockedDates.startsOn, endsOn: blockedDates.endsOn, packageIds: blockedDates.packageIds })
        .from(blockedDates).where(and(
          eq(blockedDates.tenantId, tenantId), eq(blockedDates.mode, BLOCK_MODE_CLOSED),
          sql`${blockedDates.startsOn} < ${to}::date`, sql`${blockedDates.endsOn} >= ${from}::date`,
        )),
      this.holidayCalendars?.calendarForRange({ tenantId, from, to }) ?? Promise.resolve(createHolidayCalendar({})),
    ]);
    const resources = buildResources({ spaces, links, packages });
    const resourceIds = resources.map((resource) => resource.id);
    return {
      resources,
      reservations: claims.filter((claim) => resourceIds.includes(claim.resourceId)),
      blocks: spreadBlocks({ rows: blocked, links, resourceIds }),
      markers: buildMarkers({ from, to, calendar }),
    };
  }

  private async listClaims(params: { readonly tenantId: string; readonly from: string; readonly to: string }): Promise<TimelineReservationView[]> {
    const window = sql`daterange(${params.from}::date, ${params.to}::date, '[)')`;
    const rows = await this.database.select({
      reservationId: reservations.id, resourceId: reservationResourceClaims.resourceId, code: reservations.code, guestName: reservations.guestName,
      status: reservations.status, channel: reservations.channel, externalSource: reservations.externalSource, holdExpiresAt: reservations.holdExpiresAt,
      start: sql<string>`lower(${reservationResourceClaims.period})::text`, end: sql<string>`upper(${reservationResourceClaims.period})::text`,
    }).from(reservationResourceClaims)
      .innerJoin(reservations, eq(reservations.id, reservationResourceClaims.reservationId))
      .where(and(
        eq(reservationResourceClaims.tenantId, params.tenantId), inArray(reservations.status, [...DATE_HOLDING_STATUSES]),
        sql`${reservationResourceClaims.period} && ${window}`,
      ))
      .orderBy(sql`lower(${reservationResourceClaims.period})`, asc(reservations.code));
    return rows.map((row) => ({
      ...row, status: row.status as ReservationStatus, channel: row.channel as ReservationChannel, holdExpiresAt: row.holdExpiresAt?.toISOString() ?? null,
    }));
  }
}
