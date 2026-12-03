// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { request } from './http';

export type TimelineResourceRow = { readonly id: string; readonly label: string };
export type TimelineReservationRow = {
  readonly reservationId: string;
  readonly resourceId: string;
  readonly code: string;
  readonly guestName: string;
  readonly status: 'awaiting_payment' | 'confirmed';
  readonly channel: 'whatsapp' | 'site' | 'panel' | 'ota';
  readonly externalSource: string | null;
  readonly start: string;
  readonly end: string;
  readonly holdExpiresAt: string | null;
};
export type TimelineBlockRow = { readonly id: string; readonly resourceId: string; readonly label: string; readonly start: string; readonly end: string };
export type TimelineMarkerRow = { readonly date: string; readonly kind: 'holiday'; readonly label: string };
export type ReservationTimeline = {
  readonly resources: readonly TimelineResourceRow[];
  readonly reservations: readonly TimelineReservationRow[];
  readonly blocks: readonly TimelineBlockRow[];
  readonly markers: readonly TimelineMarkerRow[];
};

// `from` inclusive, `to` exclusive (the range the grid reports).
export function fetchReservationTimeline(range: { readonly from: string; readonly to: string }): Promise<ReservationTimeline> {
  return request('/reservations/timeline', { query: { from: range.from, to: range.to } });
}
