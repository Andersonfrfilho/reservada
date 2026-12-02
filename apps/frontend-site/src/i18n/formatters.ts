// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { CURRENT_LOCALE } from './currentLocale';

// Prices stay in reais for every language; only the number format follows the visitor's language.
const currencyFormatter = new Intl.NumberFormat(CURRENT_LOCALE, { style: 'currency', currency: 'BRL' });
const numberFormatter = new Intl.NumberFormat(CURRENT_LOCALE);

export function formatCurrencyCents(cents: number): string {
  return currencyFormatter.format(cents / 100);
}

export function formatNumber(value: number): string {
  return numberFormatter.format(value);
}

// `YYYY-MM-DD` read as a calendar day (noon UTC, so no time zone moves it to the day before).
export function isoDayToDate(isoDate: string): Date {
  return new Date(`${isoDate.slice(0, 10)}T12:00:00Z`);
}

export function formatIsoDay(isoDate: string, options: Intl.DateTimeFormatOptions = { day: '2-digit', month: '2-digit', year: 'numeric' }): string {
  return new Intl.DateTimeFormat(CURRENT_LOCALE, { timeZone: 'UTC', ...options }).format(isoDayToDate(isoDate));
}

export function formatDateValue(date: Date, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(CURRENT_LOCALE, options).format(date);
}

// Sunday-first weekday names (0 = Sunday), as the calendars draw them.
export function weekdayNames(width: 'long' | 'short' | 'narrow'): readonly string[] {
  const formatter = new Intl.DateTimeFormat(CURRENT_LOCALE, { weekday: width, timeZone: 'UTC' });
  return Array.from({ length: 7 }, (_, weekday) => formatter.format(new Date(Date.UTC(2023, 0, 1 + weekday))));
}

export function monthNames(width: 'long' | 'short'): readonly string[] {
  const formatter = new Intl.DateTimeFormat(CURRENT_LOCALE, { month: width, timeZone: 'UTC' });
  return Array.from({ length: 12 }, (_, month) => formatter.format(new Date(Date.UTC(2023, month, 15))));
}

export function formatList(items: readonly string[], type: 'conjunction' | 'disjunction' = 'conjunction'): string {
  return new Intl.ListFormat(CURRENT_LOCALE, { style: 'long', type }).format(items);
}
