// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHolidayCalendar, isLocalDate, type Holiday, type HolidayCalendar } from '@adatechnology/holidays';
import { eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { tenantHolidays } from '@/infra/database/schema';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';
import { resolveHolidaySettings } from '@/shared/holidays/holidaySettings.schema';

type StoredHoliday = typeof tenantHolidays.$inferSelect;

const CACHE_TTL_MILLISECONDS = 60_000;
const CACHE_MAXIMUM_ENTRIES = 200;

/**
 * Pure: the company's holidays as the SDK's extra holidays for every year from `fromYear - 1` to `toYear + 1` (the margin keeps the
 * eve of 1 January and a bridge over the year end correct). A recurring day repeats each year; a one-off only in its own year;
 * a recurring 29 February is skipped in common years; the first holiday of a date wins.
 */
export function expandTenantHolidays(params: {
  readonly holidays: readonly Pick<StoredHoliday, 'date' | 'name' | 'isRecurring'>[]; readonly fromYear: number; readonly toYear: number;
}): Holiday[] {
  const expanded = new Map<string, Holiday>();
  for (let year = params.fromYear - 1; year <= params.toYear + 1; year += 1) {
    for (const holiday of params.holidays) {
      const date = holiday.isRecurring ? `${year}${holiday.date.slice(4)}` : holiday.date;
      if (!isLocalDate(date) || Number(date.slice(0, 4)) !== year || expanded.has(date)) continue;
      expanded.set(date, { date, name: holiday.name, kind: 'municipal' });
    }
  }
  return [...expanded.values()];
}

/**
 * The SDK calendar of a company: national + the optional ones the company turned on + its own holidays.
 *
 * The cache is per process (api and worker are separate services, each with its own copy): `invalidate` only reaches the process
 * that made the change, so every entry also expires after 60 s. A read that started before an `invalidate` never stores its result.
 */
export class HolidayCalendarProvider {
  private readonly cache = new Map<string, { readonly calendar: HolidayCalendar; readonly expiresAt: number }>();
  private readonly versions = new Map<string, number>();

  constructor(
    private readonly database: Database,
    private readonly tenants: Pick<TenantsService, 'getSiteSettings'>,
    private readonly now: () => number = Date.now,
  ) {}

  /** Calendar for a whole year; holidays of the neighbouring years are included. */
  calendarFor(params: { readonly tenantId: string; readonly year: number }): Promise<HolidayCalendar> {
    return this.calendarForRange({ tenantId: params.tenantId, from: `${params.year}-01-01`, to: `${params.year}-12-31` });
  }

  /**
   * Calendar covering `from`..`to` (inclusive, 'YYYY-MM-DD'): the company's holidays are expanded for every year of the span plus one
   * year on each side. Use it for a stay that crosses a year end; query only dates inside the span (plus the day after, for eves).
   */
  async calendarForRange(params: { readonly tenantId: string; readonly from: string; readonly to: string }): Promise<HolidayCalendar> {
    const years = [Number(params.from.slice(0, 4)), Number(params.to.slice(0, 4))];
    const fromYear = Math.min(...years);
    const toYear = Math.max(...years);
    const key = `${params.tenantId}:${fromYear}:${toYear}`;
    const cached = this.cache.get(key);
    if (cached && cached.expiresAt > this.now()) return cached.calendar;
    const version = this.versions.get(params.tenantId) ?? 0;
    const [siteSettings, holidays] = await Promise.all([
      this.tenants.getSiteSettings(params.tenantId),
      this.database.select().from(tenantHolidays).where(eq(tenantHolidays.tenantId, params.tenantId)),
    ]);
    const calendar = createHolidayCalendar({
      includeOptional: resolveHolidaySettings(siteSettings.holidaySettings).includeOptionalNationalHolidays,
      extraHolidays: expandTenantHolidays({ holidays, fromYear, toYear }),
    });
    if ((this.versions.get(params.tenantId) ?? 0) === version) this.store({ key, calendar });
    return calendar;
  }

  // Bounded: expired entries go first, then the oldest, so a caller walking through years cannot grow the cache without limit.
  private store(params: { readonly key: string; readonly calendar: HolidayCalendar }): void {
    const nowValue = this.now();
    if (this.cache.size >= CACHE_MAXIMUM_ENTRIES) {
      for (const [key, entry] of this.cache) if (entry.expiresAt <= nowValue) this.cache.delete(key);
    }
    while (this.cache.size >= CACHE_MAXIMUM_ENTRIES) {
      const oldest = this.cache.keys().next().value;
      if (oldest === undefined) break;
      this.cache.delete(oldest);
    }
    this.cache.set(params.key, { calendar: params.calendar, expiresAt: nowValue + CACHE_TTL_MILLISECONDS });
  }

  invalidate(tenantId: string): void {
    this.versions.set(tenantId, (this.versions.get(tenantId) ?? 0) + 1);
    for (const key of this.cache.keys()) if (key.startsWith(`${tenantId}:`)) this.cache.delete(key);
  }
}

const logger = createLogger('holidays');

// For callers that only refine a price with holidays (the robot): a failing calendar read costs the holiday rule, never the answer.
export async function findCalendarOrUndefined(params: {
  readonly provider: Pick<HolidayCalendarProvider, 'calendarForRange'> | undefined; readonly tenantId: string; readonly from: string; readonly to: string;
}): Promise<HolidayCalendar | undefined> {
  if (!params.provider) return undefined;
  try {
    return await params.provider.calendarForRange({ tenantId: params.tenantId, from: params.from, to: params.to });
  } catch (error) {
    logger.warn('holiday calendar unavailable, price kept without the holiday rule', { tenantId: params.tenantId, error: describeError(error) });
    return undefined;
  }
}
