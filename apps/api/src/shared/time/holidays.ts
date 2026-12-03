// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { HolidayCalendar } from '@adatechnology/holidays';

const MILLISECONDS_PER_DAY = 86_400_000;

// Notable dates that are not holidays.
const NOTABLE_DATES: Readonly<Record<string, string>> = { '12-31': 'Réveillon' };

// Guest-facing wording: the SDK's formal names mapped to the short ones the robot always used. Others (and the company's own) pass through.
const FRIENDLY_HOLIDAY_NAMES: Readonly<Record<string, string>> = {
  'Confraternização Universal': 'Ano-Novo', 'Independência do Brasil': 'Independência',
  'Carnaval (segunda-feira)': 'Carnaval', 'Carnaval (terça-feira)': 'Carnaval',
};
// Half-day point: never announced to the guest as a holiday.
const ASH_WEDNESDAY_PREFIX = 'Quarta-feira de Cinzas';

export type CommemorativeDate = { readonly date: string; readonly name: string };

export type DateOccasion = { readonly holiday?: string; readonly commemorative?: string };

// `commemorative` entries are tenant data: "MM-DD" repeats every year, "YYYY-MM-DD" is that day only.
// `calendar` is the company's (`HolidayCalendarProvider`), so the robot and the prices agree on what a holiday is.
export function occasionOf(params: { readonly isoDate: string; readonly calendar: Pick<HolidayCalendar, 'holidayOn'>; readonly commemorativeDates?: readonly CommemorativeDate[] }): DateOccasion {
  const monthDay = params.isoDate.slice(5);
  const found = params.calendar.holidayOn({ date: params.isoDate });
  const holiday = found && !found.name.startsWith(ASH_WEDNESDAY_PREFIX) ? FRIENDLY_HOLIDAY_NAMES[found.name] ?? found.name : undefined;
  const commemorative = params.commemorativeDates?.find((entry) => entry.date === params.isoDate || entry.date === monthDay)?.name ?? NOTABLE_DATES[monthDay];
  return { ...(holiday ? { holiday } : {}), ...(commemorative ? { commemorative } : {}) };
}

export function daysBetweenIso(params: { readonly from: string; readonly to: string }): number {
  return Math.round((Date.parse(`${params.to}T00:00:00Z`) - Date.parse(`${params.from}T00:00:00Z`)) / MILLISECONDS_PER_DAY);
}
