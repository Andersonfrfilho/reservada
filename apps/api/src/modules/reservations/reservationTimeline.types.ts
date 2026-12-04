// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReservationChannel, ReservationStatus } from './reservation.types';

// A row of the agenda grid: a bookable space ("unidade") or a package that has no linked space.
export type TimelineResourceView = { readonly id: string; readonly label: string };

// Days one reservation holds on one row; `end` is exclusive (the claim period, so a shared space shows on every row it holds).
export type TimelineReservationView = {
  readonly reservationId: string;
  readonly resourceId: string;
  readonly code: string;
  readonly guestName: string;
  readonly status: ReservationStatus;
  readonly channel: ReservationChannel;
  readonly externalSource: string | null;
  readonly start: string;
  readonly end: string;
  readonly holdExpiresAt: string | null;
};

// A manual block (`blocked_dates` closed) already spread over the rows it closes; `end` is exclusive.
export type TimelineBlockView = { readonly id: string; readonly resourceId: string; readonly label: string; readonly start: string; readonly end: string };

// What makes a day special. VARCHAR-like strings: the grid turns each into the class `rtl-marker--<kind>`.
export const TIMELINE_MARKER_KIND = {
  HOLIDAY: 'holiday', LOCAL_HOLIDAY: 'local-holiday', OPTIONAL_HOLIDAY: 'optional-holiday', LONG_WEEKEND: 'long-weekend',
  SEASON: 'season', HIGH_DEMAND: 'high-demand', FULL: 'full',
} as const;
export type TimelineMarkerKind = (typeof TIMELINE_MARKER_KIND)[keyof typeof TIMELINE_MARKER_KIND];

export type TimelineMarkerView = { readonly date: string; readonly kind: TimelineMarkerKind; readonly label: string };

export type ReservationTimelineView = {
  readonly resources: readonly TimelineResourceView[];
  readonly reservations: readonly TimelineReservationView[];
  readonly blocks: readonly TimelineBlockView[];
  readonly markers: readonly TimelineMarkerView[];
  // Per day of the window: units taken by holds/reservations and units open (not blocked).
  readonly occupancy: readonly TimelineDayOccupancyView[];
};

export type TimelineDayOccupancyView = { readonly date: string; readonly taken: number; readonly open: number };
