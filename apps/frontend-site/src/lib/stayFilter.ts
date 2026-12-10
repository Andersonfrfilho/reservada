// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { GuestReservation, ReservationStatus } from '../api/types';

export type StayFilterId = 'all' | 'upcoming' | 'awaiting' | 'history';

export const STAY_FILTER_IDS: readonly StayFilterId[] = ['all', 'upcoming', 'awaiting', 'history'];
export const UPCOMING_STATUSES: readonly ReservationStatus[] = ['pending', 'awaiting_payment', 'payment_confirming', 'confirmed'];
const AWAITING_STATUSES: readonly ReservationStatus[] = ['pending', 'awaiting_payment', 'payment_confirming'];

// Lowercase, no accents, single spaces: "Próximas  ESTADIAS" and "proximas estadias" match.
export function normalizeSearch(value: string): string {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

export function matchesFilter(status: ReservationStatus, filter: StayFilterId): boolean {
  if (filter === 'all') return true;
  if (filter === 'history') return !UPCOMING_STATUSES.includes(status);
  if (filter === 'awaiting') return AWAITING_STATUSES.includes(status);
  return UPCOMING_STATUSES.includes(status);
}

export function countByFilter(items: readonly GuestReservation[]): Record<StayFilterId, number> {
  const counts: Record<StayFilterId, number> = { all: items.length, upcoming: 0, awaiting: 0, history: 0 };
  for (const item of items) {
    for (const id of STAY_FILTER_IDS) if (id !== 'all' && matchesFilter(item.status, id)) counts[id] += 1;
  }
  return counts;
}

// Every word typed must appear somewhere in the text of the stay (code, package, status, dates, order codes and dishes).
export function matchesQuery(haystack: string, query: string): boolean {
  const words = normalizeSearch(query).split(' ').filter((word) => word.length > 0);
  if (words.length === 0) return true;
  const text = normalizeSearch(haystack);
  return words.every((word) => text.includes(word));
}

// "2026-12-15" also answers to "15/12", "15/12/2026" and "15-12".
export function isoDateAliases(iso: string | null): string {
  if (iso === null) return '';
  const [year, month, day] = iso.split('-');
  if (year === undefined || month === undefined || day === undefined) return iso;
  return `${iso} ${day}/${month}/${year} ${day}/${month} ${day}-${month}`;
}
