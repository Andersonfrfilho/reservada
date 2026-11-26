// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export const OCCUPANCY_WINDOW_DAYS = 14;
export const WAITING_LIST_LIMIT = 8;
export const HANDOFF_LIST_LIMIT = 5;
export const RECENT_ACTIVITY_LIMIT = 8;

export type DashboardUnit = { readonly id: string; readonly name: string };

export type CountWithPending = { readonly total: number; readonly pending: number };

export type AgendaSummary = {
  readonly checkIns: CountWithPending;
  readonly checkOuts: CountWithPending;
  readonly tableBookings: CountWithPending;
};

export type WaitingReservation = {
  readonly id: string;
  readonly code: string;
  readonly guestName: string;
  readonly kind: string;
  readonly requestType: string;
  readonly packageName: string | null;
  readonly checkIn: string;
  readonly checkOut: string | null;
  readonly guests: number;
  readonly createdAt: string;
};

export type WaitingSummary = {
  readonly pendingTotal: number;
  readonly quoteTotal: number;
  readonly items: readonly WaitingReservation[];
};

export type HandoffSummary = {
  readonly total: number;
  readonly items: readonly { readonly id: string; readonly clientName: string | null; readonly lastAt: string }[];
};

export type OccupancyRow = { readonly packageId: string; readonly packageName: string; readonly category: string; readonly occupiedDays: number; readonly percent: number };

export type OccupancySummary = {
  readonly from: string;
  readonly to: string;
  readonly days: number;
  readonly averagePercent: number;
  readonly rows: readonly OccupancyRow[];
};

export type EstimatedValue = {
  readonly cents: number;
  readonly reservations: number;
  readonly withoutPrice: number;
};

export type RecentActivity = {
  readonly id: string;
  readonly action: string;
  readonly actorName: string | null;
  readonly targetKind: string | null;
  readonly targetId: string | null;
  readonly createdAt: string;
};

export type DashboardView = {
  readonly today: string;
  readonly period: { readonly from: string; readonly to: string };
  readonly units: readonly DashboardUnit[];
  readonly unitId: string;
  readonly agenda: AgendaSummary | null;
  readonly advanceOrders: CountWithPending | null;
  readonly waiting: WaitingSummary | null;
  readonly handoff: HandoffSummary | null;
  readonly occupancy: OccupancySummary | null;
  readonly estimatedValue: EstimatedValue | null;
  readonly recent: readonly RecentActivity[] | null;
};
