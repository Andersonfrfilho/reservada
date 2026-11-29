// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { monthNames, weekdayNames } from '../i18n/formatters';
import { t } from '../i18n/messages';

// Intl abbreviations carry a trailing dot in some languages ("sex.", "jan."); the calendars draw them without it.
function withoutDot(names: readonly string[]): readonly string[] {
  return names.map((name) => name.replace(/\.$/, ''));
}

export const WEEKDAY_ABBREVIATIONS = withoutDot(weekdayNames('short'));
export const WEEKDAY_NAMES = weekdayNames('long');
export const MONTH_ABBREVIATIONS = withoutDot(monthNames('short'));
export const MONTH_NAMES = monthNames('long');
const DAY_MS = 86_400_000;
const FRIDAY = 5;
const FIRST_STAY_OFFSET_DAYS = 4;
const DEFAULT_NIGHTS = 2;

export type Stay = { readonly checkIn: Date | undefined; readonly checkOut: Date | undefined; readonly adults: number; readonly children: number };

export function today(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

export function addDays(date: Date, amount: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + amount);
}

export function diffInDays(from: Date, to: Date): number {
  return Math.round((to.getTime() - from.getTime()) / DAY_MS);
}

export function toIso(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function parseIso(value: string): Date | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (match === null) return undefined;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

export function pluralize(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

export function formatDayMonth(date: Date): string {
  return t('stay.dates.dayMonth', { weekday: WEEKDAY_ABBREVIATIONS[date.getDay()], day: String(date.getDate()), month: MONTH_ABBREVIATIONS[date.getMonth()] });
}

export function formatFullDate(date: Date): string {
  return t('stay.dates.fullDate', { weekday: WEEKDAY_NAMES[date.getDay()], day: String(date.getDate()), month: MONTH_NAMES[date.getMonth()], year: String(date.getFullYear()) });
}

export function formatNights(count: number): string {
  return t('stay.dates.nights', { count });
}

export function formatRangeLabel(checkIn: Date | undefined, checkOut: Date | undefined): string {
  if (checkIn === undefined) return '';
  if (checkOut === undefined) return t('stay.dates.rangeOpen', { from: formatDayMonth(checkIn) });
  return t('stay.dates.range', { from: formatDayMonth(checkIn), to: formatDayMonth(checkOut), nights: formatNights(diffInDays(checkIn, checkOut)) });
}

export function formatGuestsLabel(adults: number, children: number): string {
  const adultsLabel = t('stay.dates.adults', { count: adults });
  return children === 0 ? adultsLabel : `${adultsLabel} · ${t('stay.dates.children', { count: children })}`;
}

// Same default as the prototype: the first Friday at least four days ahead, two nights, two adults.
export function defaultStay(): Stay {
  let checkIn = addDays(today(), FIRST_STAY_OFFSET_DAYS);
  while (checkIn.getDay() !== FRIDAY) checkIn = addDays(checkIn, 1);
  return { checkIn, checkOut: addDays(checkIn, DEFAULT_NIGHTS), adults: 2, children: 0 };
}
