// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHolidayCalendar } from '@adatechnology/holidays';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { blockedDates, bookableResources, bookingSeasons, packageResources, reservationResourceClaims, reservations } from '@/infra/database/schema';
import type { PackagesService } from '@/modules/catalog/packages.service';
import type { HolidayCalendarProvider } from '@/modules/holidays/holidayCalendar.provider';
import { addDaysToIso } from '@/shared/time/dates';

import { DATE_HOLDING_STATUSES, type ReservationChannel, type ReservationStatus } from './reservation.types';
import { buildDayMarkers, eachDay } from './reservationTimeline.markers';
import type {
  ReservationTimelineView, TimelineDayOccupancyView, TimelineBlockView, TimelineMarkerView, TimelineReservationView, TimelineResourceView,
} from './reservationTimeline.types';

const BLOCK_MODE_CLOSED = 'closed';
const LODGING_CATEGORY = 'lodging';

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

// Rows a lodging package uses: occupancy and demand are about rooms, an empty event hall at Christmas is no free bed.
// A company without lodging counts every row.
export function lodgingRowIds(params: {
  readonly resourceIds: readonly string[];
  readonly links: readonly LinkRow[];
  readonly packages: readonly { readonly id: string; readonly category: string }[];
}): string[] {
  const lodging = new Set(params.packages.filter((item) => item.category === LODGING_CATEGORY).map((item) => item.id));
  const rows = new Set([...lodging, ...params.links.filter((link) => lodging.has(link.packageId)).map((link) => link.resourceId)]);
  const lodgingRows = params.resourceIds.filter((resourceId) => rows.has(resourceId));
  return lodgingRows.length > 0 ? lodgingRows : [...params.resourceIds];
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

// Per day, over the given rows: how many a hold/reservation takes and how many are open (rows closed by a block do not count).
export function occupancyOfDays(params: {
  readonly from: string; readonly to: string; readonly resourceIds: readonly string[];
  readonly reservations: readonly Pick<TimelineReservationView, 'resourceId' | 'start' | 'end'>[];
  readonly blocks: readonly Pick<TimelineBlockView, 'resourceId' | 'start' | 'end'>[];
}): TimelineDayOccupancyView[] {
  const counted = new Set(params.resourceIds);
  return eachDay(params).map((date) => {
    const covers = (range: { readonly start: string; readonly end: string }): boolean => range.start <= date && date < range.end;
    const blocked = new Set(params.blocks.filter(covers).map((block) => block.resourceId).filter((resourceId) => counted.has(resourceId)));
    const taken = new Set(params.reservations.filter(covers).map((row) => row.resourceId).filter((resourceId) => counted.has(resourceId) && !blocked.has(resourceId)));
    return { date, taken: taken.size, open: params.resourceIds.length - blocked.size };
  });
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
    const [spaces, links, packages, claims, blocked, calendar, seasons] = await Promise.all([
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
      this.database.select({ name: bookingSeasons.name, startsOn: bookingSeasons.startsOn, endsOn: bookingSeasons.endsOn }).from(bookingSeasons)
        .where(and(
          eq(bookingSeasons.tenantId, tenantId), eq(bookingSeasons.isActive, true),
          sql`${bookingSeasons.startsOn} < ${to}::date`, sql`${bookingSeasons.endsOn} >= ${from}::date`,
        )),
    ]);
    const resources = buildResources({ spaces, links, packages });
    const resourceIds = resources.map((resource) => resource.id);
    const known = new Set(resourceIds);
    const rows = claims.filter((claim) => known.has(claim.resourceId));
    const blocks = spreadBlocks({ rows: blocked, links, resourceIds });
    const occupancy = occupancyOfDays({ from, to, resourceIds: lodgingRowIds({ resourceIds, links, packages }), reservations: rows, blocks });
    const occupancyByDay = new Map(occupancy.map((day) => [day.date, day]));
    return { resources, reservations: rows, blocks, markers: buildDayMarkers({ from, to, calendar, seasons, occupancyByDay }), occupancy };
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
