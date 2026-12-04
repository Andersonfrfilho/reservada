// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { addDaysToIso } from '@/shared/time/dates';

import type { ReservationTimelineView, TimelineReservationView } from './reservationTimeline.types';

// Days ahead the "entradas e saídas" list covers, today included.
export const OVERVIEW_MOVEMENT_DAYS = 7;
// Days ahead read to find holds and portal bookings.
export const OVERVIEW_WINDOW_DAYS = 120;
const LIST_LIMIT = 8;

export type AgendaOverviewEntry = {
  readonly reservationId: string;
  readonly code: string;
  readonly guestName: string;
  readonly units: readonly string[];
  readonly checkIn: string;
  readonly checkOut: string;
  readonly status: TimelineReservationView['status'];
  readonly channel: TimelineReservationView['channel'];
  readonly externalSource: string | null;
  readonly holdExpiresAt: string | null;
};

export type AgendaOverviewView = {
  readonly today: string;
  readonly arrivals: readonly AgendaOverviewEntry[];
  readonly departures: readonly AgendaOverviewEntry[];
  readonly holds: readonly AgendaOverviewEntry[];
  readonly portal: readonly AgendaOverviewEntry[];
  readonly counts: { readonly arrivals: number; readonly departures: number; readonly holds: number; readonly portal: number };
};

// One entry per reservation: a stay on two units comes as two claims with the same dates.
function entriesOf(timeline: ReservationTimelineView): AgendaOverviewEntry[] {
  const labels = new Map(timeline.resources.map((resource) => [resource.id, resource.label]));
  const byReservation = new Map<string, AgendaOverviewEntry>();
  for (const row of timeline.reservations) {
    const unit = labels.get(row.resourceId) ?? '';
    const known = byReservation.get(row.reservationId);
    if (known) {
      byReservation.set(row.reservationId, {
        ...known, units: [...known.units, unit], checkIn: row.start < known.checkIn ? row.start : known.checkIn, checkOut: row.end > known.checkOut ? row.end : known.checkOut,
      });
      continue;
    }
    byReservation.set(row.reservationId, {
      reservationId: row.reservationId, code: row.code, guestName: row.guestName, units: [unit], checkIn: row.start, checkOut: row.end,
      status: row.status, channel: row.channel, externalSource: row.externalSource, holdExpiresAt: row.holdExpiresAt,
    });
  }
  return [...byReservation.values()];
}

function byDateThenCode(field: 'checkIn' | 'checkOut') {
  return (left: AgendaOverviewEntry, right: AgendaOverviewEntry): number => left[field].localeCompare(right[field]) || left.code.localeCompare(right.code);
}

/**
 * Pure: the lists beside the agenda grid, counted from `today` (company time zone). Arrivals and departures of the next days,
 * holds waiting for payment (soonest deadline first) and upcoming portal bookings. Lists are capped; `counts` has the totals.
 */
export function buildAgendaOverview(params: { readonly today: string; readonly timeline: ReservationTimelineView }): AgendaOverviewView {
  const { today } = params;
  const movementEnd = addDaysToIso({ isoDate: today, days: OVERVIEW_MOVEMENT_DAYS });
  const entries = entriesOf(params.timeline);
  const arrivals = entries.filter((entry) => entry.checkIn >= today && entry.checkIn < movementEnd).sort(byDateThenCode('checkIn'));
  const departures = entries.filter((entry) => entry.checkOut >= today && entry.checkOut < movementEnd).sort(byDateThenCode('checkOut'));
  const holds = entries.filter((entry) => entry.status === 'awaiting_payment')
    .sort((left, right) => (left.holdExpiresAt ?? '').localeCompare(right.holdExpiresAt ?? '') || left.code.localeCompare(right.code));
  const portal = entries.filter((entry) => entry.channel === 'ota' && entry.checkOut > today).sort(byDateThenCode('checkIn'));
  return {
    today,
    arrivals: arrivals.slice(0, LIST_LIMIT), departures: departures.slice(0, LIST_LIMIT), holds: holds.slice(0, LIST_LIMIT), portal: portal.slice(0, LIST_LIMIT),
    counts: { arrivals: arrivals.length, departures: departures.length, holds: holds.length, portal: portal.length },
  };
}
