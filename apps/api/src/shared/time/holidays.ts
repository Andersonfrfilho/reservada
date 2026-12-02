// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHolidayCalendar } from '@adatechnology/holidays';

const MILLISECONDS_PER_DAY = 86_400_000;

// Notable dates that are not holidays.
const NOTABLE_DATES: Readonly<Record<string, string>> = { '12-31': 'Réveillon' };

// Optional points (Carnaval, Corpus Christi) count as holidays for the guest-facing text; Ash Wednesday (half day) does not.
const ASH_WEDNESDAY_PREFIX = 'Quarta-feira de Cinzas';
const nationalCalendar = createHolidayCalendar({ includeOptional: true });

export type CommemorativeDate = { readonly date: string; readonly name: string };

export type DateOccasion = { readonly holiday?: string; readonly commemorative?: string };

// `commemorative` entries are tenant data: "MM-DD" repeats every year, "YYYY-MM-DD" is that day only.
export function occasionOf(params: { readonly isoDate: string; readonly commemorativeDates?: readonly CommemorativeDate[] }): DateOccasion {
  const monthDay = params.isoDate.slice(5);
  const national = nationalCalendar.holidayOn({ date: params.isoDate });
  const holiday = national && !national.name.startsWith(ASH_WEDNESDAY_PREFIX) ? national.name : undefined;
  const commemorative = params.commemorativeDates?.find((entry) => entry.date === params.isoDate || entry.date === monthDay)?.name ?? NOTABLE_DATES[monthDay];
  return { ...(holiday ? { holiday } : {}), ...(commemorative ? { commemorative } : {}) };
}

export function daysBetweenIso(params: { readonly from: string; readonly to: string }): number {
  return Math.round((Date.parse(`${params.to}T00:00:00Z`) - Date.parse(`${params.from}T00:00:00Z`)) / MILLISECONDS_PER_DAY);
}
