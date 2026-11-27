// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { reservations } from '@/infra/database/schema';

export const RESERVATION_STATUSES = ['pending', 'confirmed', 'refused', 'cancelled'] as const;
export type ReservationStatus = (typeof RESERVATION_STATUSES)[number];
export const RESERVATION_CHANNELS = ['whatsapp', 'site', 'panel'] as const;
export type ReservationChannel = (typeof RESERVATION_CHANNELS)[number];
export type ReservationKind = 'lodging' | 'event' | 'restaurant';
export const RESERVATION_KINDS = ['lodging', 'event', 'restaurant'] as const;
export type ReservationRequestType = 'reservation' | 'quote';

export const RESERVATION_STATUS_LABEL: Readonly<Record<ReservationStatus, string>> = {
  pending: 'Pré-reserva (aguardando confirmação)',
  confirmed: 'Confirmada',
  refused: 'Recusada',
  cancelled: 'Cancelada',
};

export type ReservationRow = typeof reservations.$inferSelect;

export type ReservationInput = {
  readonly kind: ReservationKind;
  readonly packageId: string | null;
  readonly guestName: string;
  readonly guestPhone: string;
  readonly guestEmail: string | null;
  readonly checkIn: string;
  readonly checkOut: string | null;
  readonly guests: number;
  readonly notes: string;
  readonly reservedTime?: string | null;
};

export type ReservationView = {
  readonly id: string;
  readonly code: string;
  readonly channel: ReservationChannel;
  readonly kind: ReservationKind;
  readonly requestType: ReservationRequestType;
  readonly status: ReservationStatus;
  readonly statusNote: string;
  readonly packageId: string | null;
  readonly packageName: string | null;
  readonly guestName: string;
  readonly guestPhone: string;
  readonly guestPhoneFormatted: string;
  readonly guestEmail: string | null;
  readonly checkIn: string;
  readonly checkOut: string | null;
  readonly guests: number;
  readonly reservedTime: string | null;
  readonly notes: string;
  readonly companionsCount: number;
  readonly conversationId: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
};

export type AuditEntryView = {
  readonly id: string;
  readonly action: string;
  readonly actorName: string | null;
  readonly metadata: Record<string, unknown>;
  readonly createdAt: string;
};

export function toReservationView(params: {
  readonly row: ReservationRow;
  readonly conversationId: string | null;
  readonly phoneFormatted: string;
  readonly companionsCount: number;
}): ReservationView {
  const { row } = params;
  return {
    id: row.id,
    code: row.code,
    channel: row.channel as ReservationChannel,
    kind: row.kind as ReservationKind,
    requestType: row.requestType as ReservationRequestType,
    status: row.status as ReservationStatus,
    statusNote: row.statusNote,
    packageId: row.packageId,
    packageName: row.packageName,
    guestName: row.guestName,
    guestPhone: row.guestPhone,
    guestPhoneFormatted: params.phoneFormatted,
    guestEmail: row.guestEmail,
    checkIn: row.checkIn,
    checkOut: row.checkOut,
    guests: row.guests,
    reservedTime: row.reservedTime,
    notes: row.notes,
    companionsCount: params.companionsCount,
    conversationId: params.conversationId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
