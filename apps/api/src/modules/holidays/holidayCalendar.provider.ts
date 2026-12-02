// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHolidayCalendar, isLocalDate, type Holiday, type HolidayCalendar } from '@adatechnology/holidays';
import { eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { tenantHolidays } from '@/infra/database/schema';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { resolveHolidaySettings } from '@/shared/holidays/holidaySettings.schema';

type StoredHoliday = typeof tenantHolidays.$inferSelect;

// Years around the asked one, so the eve of 1 January and a bridge over the year end see the neighbouring year's holidays.
const NEIGHBOUR_YEARS = [-1, 0, 1] as const;

// Pure: the company's holidays as the SDK's extra holidays for one year (a recurring day repeats; a one-off only in its year).
export function expandTenantHolidays(params: { readonly holidays: readonly Pick<StoredHoliday, 'date' | 'name' | 'isRecurring'>[]; readonly year: number }): Holiday[] {
  const expanded = new Map<string, Holiday>();
  for (const year of NEIGHBOUR_YEARS.map((offset) => params.year + offset)) {
    for (const holiday of params.holidays) {
      const date = holiday.isRecurring ? `${year}${holiday.date.slice(4)}` : holiday.date;
      if (!isLocalDate(date) || Number(date.slice(0, 4)) !== year || expanded.has(date)) continue;
      expanded.set(date, { date, name: holiday.name, kind: 'municipal' });
    }
  }
  return [...expanded.values()];
}

// The SDK calendar of a company: national + the optional ones the company turned on + its own holidays. Cached by company and
// year; every change to the company's holidays or setting calls `invalidate`.
export class HolidayCalendarProvider {
  private readonly cache = new Map<string, HolidayCalendar>();

  constructor(private readonly database: Database, private readonly tenants: Pick<TenantsService, 'getSiteSettings'>) {}

  async calendarFor(params: { readonly tenantId: string; readonly year: number }): Promise<HolidayCalendar> {
    const key = `${params.tenantId}:${params.year}`;
    const cached = this.cache.get(key);
    if (cached) return cached;
    const [siteSettings, holidays] = await Promise.all([
      this.tenants.getSiteSettings(params.tenantId),
      this.database.select().from(tenantHolidays).where(eq(tenantHolidays.tenantId, params.tenantId)),
    ]);
    const calendar = createHolidayCalendar({
      includeOptional: resolveHolidaySettings(siteSettings.holidaySettings).includeOptionalNationalHolidays,
      extraHolidays: expandTenantHolidays({ holidays, year: params.year }),
    });
    this.cache.set(key, calendar);
    return calendar;
  }

  invalidate(tenantId: string): void {
    for (const key of this.cache.keys()) if (key.startsWith(`${tenantId}:`)) this.cache.delete(key);
  }
}
