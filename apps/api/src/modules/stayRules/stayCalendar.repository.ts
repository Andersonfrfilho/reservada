// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { asc, eq } from 'drizzle-orm';

import type { DatabaseExecutor } from '@/infra/database/connection';
import { blockedDates, bookingSeasons, staffDaysOff } from '@/infra/database/schema';
import type { PackagePricing } from '@/shared/booking/packageDetails.types';
import type { BlockedDate, BlockedDateMode, BookingSeason, DayOffBlock, StaffDayOff, StayCalendar, StayRuleShape } from '@/shared/booking/stayRules.types';

export function toSeason(row: typeof bookingSeasons.$inferSelect): BookingSeason {
  return {
    id: row.id, name: row.name, startsOn: row.startsOn, endsOn: row.endsOn, packageIds: row.packageIds, startWeekdays: row.startWeekdays,
    endWeekday: row.endWeekday, nights: row.nights, minNights: row.minNights, pricing: (row.pricing as PackagePricing | null) ?? null, notice: row.notice, campaignLine: row.campaignLine, isActive: row.isActive,
  };
}

export function toDayOff(row: typeof staffDaysOff.$inferSelect): StaffDayOff {
  return { id: row.id, label: row.label, weekdays: row.weekdays, blocks: row.blocks as DayOffBlock };
}

export function toBlockedDate(row: typeof blockedDates.$inferSelect): BlockedDate {
  return { id: row.id, label: row.label, startsOn: row.startsOn, endsOn: row.endsOn, mode: row.mode as BlockedDateMode, packageIds: row.packageIds, rule: (row.rule as StayRuleShape | null) ?? null };
}

// The whole company calendar (a few rows per company): read once per request, resolved in memory.
export async function loadStayCalendar(params: { readonly executor: DatabaseExecutor; readonly tenantId: string }): Promise<StayCalendar> {
  const { executor, tenantId } = params;
  const [seasons, daysOff, blocked] = await Promise.all([
    executor.select().from(bookingSeasons).where(eq(bookingSeasons.tenantId, tenantId)).orderBy(asc(bookingSeasons.startsOn), asc(bookingSeasons.name)),
    executor.select().from(staffDaysOff).where(eq(staffDaysOff.tenantId, tenantId)).orderBy(asc(staffDaysOff.label)),
    executor.select().from(blockedDates).where(eq(blockedDates.tenantId, tenantId)).orderBy(asc(blockedDates.startsOn), asc(blockedDates.label)),
  ]);
  return { seasons: seasons.map(toSeason), daysOff: daysOff.map(toDayOff), blockedDates: blocked.map(toBlockedDate) };
}
