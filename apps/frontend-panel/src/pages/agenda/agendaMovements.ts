// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { AgendaOverview, AgendaOverviewEntry } from '@/api/reservationTimelineApi';

export type Movement = { readonly kind: 'arrival' | 'departure'; readonly date: string; readonly entry: AgendaOverviewEntry };

// Arrivals and departures in one day-by-day list; on the same day the departure comes first (the unit frees before it fills).
export function movementsOf(overview: Pick<AgendaOverview, 'arrivals' | 'departures'>): Movement[] {
  const movements: Movement[] = [
    ...overview.departures.map((entry) => ({ kind: 'departure' as const, date: entry.checkOut, entry })),
    ...overview.arrivals.map((entry) => ({ kind: 'arrival' as const, date: entry.checkIn, entry })),
  ];
  return movements.sort((left, right) => left.date.localeCompare(right.date) || (left.kind === right.kind ? left.entry.code.localeCompare(right.entry.code) : left.kind === 'departure' ? -1 : 1));
}
