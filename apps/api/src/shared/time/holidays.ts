// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { addDaysToIso } from './dates';

const MILLISECONDS_PER_DAY = 86_400_000;

// Fixed national holidays (month-day), same names as the panel/site date pickers.
const FIXED_HOLIDAYS: Readonly<Record<string, string>> = {
  '01-01': 'Ano-Novo', '04-21': 'Tiradentes', '05-01': 'Dia do Trabalho', '09-07': 'Independência', '10-12': 'Nossa Senhora Aparecida',
  '11-02': 'Finados', '11-15': 'Proclamação da República', '11-20': 'Consciência Negra', '12-25': 'Natal',
};

// Notable dates that are not holidays.
const NOTABLE_DATES: Readonly<Record<string, string>> = { '12-31': 'Réveillon' };

// Offsets from Easter Sunday of the movable national holidays.
const EASTER_HOLIDAYS: readonly (readonly [number, string])[] = [[-48, 'Carnaval'], [-47, 'Carnaval'], [-2, 'Sexta-feira Santa'], [60, 'Corpus Christi']];

export type CommemorativeDate = { readonly date: string; readonly name: string };

// Anonymous Gregorian algorithm (Meeus/Jones/Butcher).
export function easterIso(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export type DateOccasion = { readonly holiday?: string; readonly commemorative?: string };

// `commemorative` entries are tenant data: "MM-DD" repeats every year, "YYYY-MM-DD" is that day only.
export function occasionOf(params: { readonly isoDate: string; readonly commemorativeDates?: readonly CommemorativeDate[] }): DateOccasion {
  const monthDay = params.isoDate.slice(5);
  const year = Number(params.isoDate.slice(0, 4));
  const easter = easterIso(year);
  const movable = EASTER_HOLIDAYS.find(([offset]) => addDaysToIso({ isoDate: easter, days: offset }) === params.isoDate)?.[1];
  const holiday = FIXED_HOLIDAYS[monthDay] ?? movable;
  const commemorative = params.commemorativeDates?.find((entry) => entry.date === params.isoDate || entry.date === monthDay)?.name ?? NOTABLE_DATES[monthDay];
  return { ...(holiday ? { holiday } : {}), ...(commemorative ? { commemorative } : {}) };
}

export function daysBetweenIso(params: { readonly from: string; readonly to: string }): number {
  return Math.round((Date.parse(`${params.to}T00:00:00Z`) - Date.parse(`${params.from}T00:00:00Z`)) / MILLISECONDS_PER_DAY);
}
