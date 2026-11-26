// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { addDays, parseIso, toIso, today } from './dateHelpers';

const DATE_DIGITS = 8;
const MINIMUM_YEAR = 1900;
const LAST_WEEK_DAYS = 6;

export type PeriodQuickPick = { readonly id: string; readonly label: string; readonly from: Date; readonly to: Date };

// Digits only, shaped as dd/mm/aaaa while typing; a pasted ISO date (aaaa-mm-dd) is converted.
export function maskDateInput(raw: string): string {
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw.trim());
  const digits = (iso === null ? raw : `${iso[3]}${iso[2]}${iso[1]}`).replace(/\D/g, '').slice(0, DATE_DIGITS);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

export function isCompleteDateText(text: string): boolean {
  return text.length === 'dd/mm/aaaa'.length;
}

// A real calendar day or undefined (31/02/2026 and year before 1900 are refused).
export function parseBrazilianDate(text: string): Date | undefined {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
  if (match === null) return undefined;
  const [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(year, month - 1, day);
  const isReal = date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
  return isReal && year >= MINIMUM_YEAR ? date : undefined;
}

export function formatBrazilianDate(date: Date): string {
  return `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}/${date.getFullYear()}`;
}

export function isoToBrazilian(isoDate: string): string {
  const date = parseIso(isoDate);
  return date === undefined ? '' : formatBrazilianDate(date);
}

export function listPeriodQuickPicks(): readonly PeriodQuickPick[] {
  const now = today();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const previousMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return [
    { id: 'today', label: 'Hoje', from: now, to: now },
    { id: 'last-7-days', label: 'Últimos 7 dias', from: addDays(now, -LAST_WEEK_DAYS), to: now },
    { id: 'this-month', label: 'Este mês', from: monthStart, to: new Date(now.getFullYear(), now.getMonth() + 1, 0) },
    { id: 'last-month', label: 'Mês passado', from: previousMonthStart, to: addDays(monthStart, -1) },
  ];
}

export function isSamePeriod(pick: PeriodQuickPick, from: string, to: string): boolean {
  return toIso(pick.from) === from && toIso(pick.to) === to;
}

// Query-string safe: a real ISO day or '' (so a hand-edited URL never reaches the API as a 400).
export function normalizeIsoDate(value: string): string {
  const date = parseIso(value);
  return date === undefined || toIso(date) !== value ? '' : value;
}
