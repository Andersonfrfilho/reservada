// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { request } from './http';

export type TimelineResourceRow = { readonly id: string; readonly label: string };
export type TimelineReservationRow = {
  readonly reservationId: string;
  readonly resourceId: string;
  readonly code: string;
  readonly guestName: string;
  readonly status: 'awaiting_payment' | 'payment_confirming' | 'confirmed';
  readonly channel: 'whatsapp' | 'site' | 'panel' | 'ota';
  readonly externalSource: string | null;
  readonly start: string;
  readonly end: string;
  readonly holdExpiresAt: string | null;
};
export type TimelineBlockRow = { readonly id: string; readonly resourceId: string; readonly label: string; readonly start: string; readonly end: string };
export type TimelineMarkerKind = 'holiday' | 'local-holiday' | 'optional-holiday' | 'long-weekend' | 'season' | 'high-demand' | 'full';
export type TimelineMarkerRow = { readonly date: string; readonly kind: TimelineMarkerKind; readonly label: string };
export type TimelineDayOccupancy = { readonly date: string; readonly taken: number; readonly open: number };
export type ReservationTimeline = {
  readonly resources: readonly TimelineResourceRow[];
  readonly reservations: readonly TimelineReservationRow[];
  readonly blocks: readonly TimelineBlockRow[];
  readonly markers: readonly TimelineMarkerRow[];
  readonly occupancy: readonly TimelineDayOccupancy[];
};

export type AgendaOverviewEntry = {
  readonly reservationId: string;
  readonly code: string;
  readonly guestName: string;
  readonly units: readonly string[];
  readonly checkIn: string;
  readonly checkOut: string;
  readonly status: TimelineReservationRow['status'];
  readonly channel: TimelineReservationRow['channel'];
  readonly externalSource: string | null;
  readonly holdExpiresAt: string | null;
};
export type AgendaOverview = {
  readonly today: string;
  readonly arrivals: readonly AgendaOverviewEntry[];
  readonly departures: readonly AgendaOverviewEntry[];
  readonly holds: readonly AgendaOverviewEntry[];
  readonly portal: readonly AgendaOverviewEntry[];
  readonly counts: { readonly arrivals: number; readonly departures: number; readonly holds: number; readonly portal: number };
};

// `from` inclusive, `to` exclusive (the range the grid reports).
export function fetchReservationTimeline(range: { readonly from: string; readonly to: string }): Promise<ReservationTimeline> {
  return request('/reservations/timeline', { query: { from: range.from, to: range.to } });
}

// Lists beside the grid, counted from today in the company's time zone.
export function fetchAgendaOverview(): Promise<AgendaOverview> {
  return request('/reservations/agenda-overview');
}
