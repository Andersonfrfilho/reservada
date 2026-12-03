// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { TimelineDayMarker, TimelineItem, TimelineStatus } from '@adatechnology/resource-timeline-ui';

import type { ReservationTimeline, TimelineBlockRow, TimelineReservationRow } from '@/api/reservationTimelineApi';

export const TIMELINE_STATUS = { HOLD: 'hold', CONFIRMED: 'confirmed', PORTAL: 'portal', BLOCKED: 'blocked' } as const;
export type TimelineStatusKey = (typeof TIMELINE_STATUS)[keyof typeof TIMELINE_STATUS];

export const TIMELINE_STATUSES: readonly TimelineStatus[] = [
  { key: TIMELINE_STATUS.HOLD, label: 'Pré-reserva' },
  { key: TIMELINE_STATUS.CONFIRMED, label: 'Confirmada' },
  { key: TIMELINE_STATUS.PORTAL, label: 'Portal' },
  { key: TIMELINE_STATUS.BLOCKED, label: 'Bloqueio' },
];

const HOLD_DESCRIPTION = 'Pré-reserva aguardando pagamento';

export function statusOfReservation(row: Pick<TimelineReservationRow, 'status' | 'channel'>): TimelineStatusKey {
  if (row.status === 'awaiting_payment') return TIMELINE_STATUS.HOLD;
  return row.channel === 'ota' ? TIMELINE_STATUS.PORTAL : TIMELINE_STATUS.CONFIRMED;
}

function describeDay(isoDate: string): string {
  const [, month, day] = isoDate.split('-');
  return `${day}/${month}`;
}

// `end` is exclusive: the last night is the day before.
function describePeriod(params: { readonly start: string; readonly end: string }): string {
  const lastDay = new Date(Date.parse(`${params.end}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  return lastDay <= params.start ? describeDay(params.start) : `${describeDay(params.start)} a ${describeDay(lastDay)}`;
}

const STATUS_DESCRIPTION: Readonly<Record<TimelineStatusKey, string>> = {
  [TIMELINE_STATUS.HOLD]: HOLD_DESCRIPTION, [TIMELINE_STATUS.CONFIRMED]: 'Reserva confirmada',
  [TIMELINE_STATUS.PORTAL]: 'Reserva de portal', [TIMELINE_STATUS.BLOCKED]: 'Bloqueio',
};

export function reservationToItem(row: TimelineReservationRow): TimelineItem {
  const status = statusOfReservation(row);
  const isHold = status === TIMELINE_STATUS.HOLD;
  const source = status === TIMELINE_STATUS.PORTAL && row.externalSource ? ` (${row.externalSource})` : '';
  return {
    id: `${row.reservationId}:${row.resourceId}`,
    resourceId: row.resourceId,
    start: row.start,
    end: row.end,
    status,
    label: row.code,
    tooltip: `${row.code} · ${row.guestName} · ${describePeriod(row)} · ${STATUS_DESCRIPTION[status]}${source}`,
    ...(isHold && row.holdExpiresAt ? { countdownUntil: row.holdExpiresAt, isTentative: true } : {}),
    ...(isHold && !row.holdExpiresAt ? { isTentative: true } : {}),
  };
}

export function blockToItem(row: TimelineBlockRow): TimelineItem {
  return {
    id: `block:${row.id}`, resourceId: row.resourceId, start: row.start, end: row.end, status: TIMELINE_STATUS.BLOCKED,
    label: row.label, tooltip: `${row.label} · ${describePeriod(row)} · Bloqueio manual`,
  };
}

export function timelineToItems(timeline: ReservationTimeline): TimelineItem[] {
  return [...timeline.reservations.map(reservationToItem), ...timeline.blocks.map(blockToItem)];
}

export function timelineToMarkers(timeline: ReservationTimeline): TimelineDayMarker[] {
  return timeline.markers.map((marker) => ({ date: marker.date, kind: marker.kind, label: marker.label }));
}

// The reservation id behind a bar (`<reservationId>:<resourceId>`); a block has none.
export function reservationIdOfItem(itemId: string): string | undefined {
  return itemId.startsWith('block:') ? undefined : itemId.split(':')[0];
}
