// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, asc, eq, inArray, sql } from 'drizzle-orm';

import { reservations, tenants } from '@/infra/database/schema';
import type { ReservationRow } from '@/modules/reservations/reservation.types';
import { canonicalPhoneSql, reservationPhoneOf } from '@/shared/text/formatters';
import { readLocalClock } from '@/shared/time/dates';

import type { BotFlowServices } from './botFlow.types';

const ACTIVE_STATUSES = ['pending', 'confirmed'];
const MONTH_ABBREVIATIONS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'] as const;

export const RESERVATION_KIND_LABEL: Readonly<Record<string, string>> = {
  lodging: '🏡 Hospedagem', event: '🎉 Evento', restaurant: '🍽️ Mesa no restaurante',
};

export const STATUS_WORD: Readonly<Record<string, string>> = {
  pending: 'aguardando a confirmação da equipe', confirmed: 'confirmada',
};

function shortDate(isoDate: string): { readonly day: number; readonly month: number } {
  const [, month, day] = isoDate.split('-');
  return { day: Number(day), month: Number(month) };
}

// "4–6 dez", "28 nov–2 dez" or "4 dez" for a single day.
export function describeShortRange(params: { readonly checkIn: string; readonly checkOut: string | null }): string {
  const start = shortDate(params.checkIn);
  const monthName = (month: number): string => MONTH_ABBREVIATIONS[month - 1] ?? '';
  if (!params.checkOut || params.checkOut === params.checkIn) return `${start.day} ${monthName(start.month)}`;
  const end = shortDate(params.checkOut);
  return start.month === end.month
    ? `${start.day}–${end.day} ${monthName(end.month)}`
    : `${start.day} ${monthName(start.month)}–${end.day} ${monthName(end.month)}`;
}

export function describeReservationWhen(row: Pick<ReservationRow, 'kind' | 'checkIn' | 'checkOut' | 'reservedTime'>): string {
  if (row.kind === 'restaurant') return `${describeShortRange({ checkIn: row.checkIn, checkOut: null })}${row.reservedTime ? ` às ${row.reservedTime}` : ''}`;
  return describeShortRange({ checkIn: row.checkIn, checkOut: row.checkOut });
}

export function describeReservationPackage(row: Pick<ReservationRow, 'kind' | 'packageName'>): string {
  return row.packageName ?? (row.kind === 'restaurant' ? 'mesa no restaurante' : 'pacote a combinar');
}

export async function loadTimezone(params: { readonly services: Pick<BotFlowServices, 'database'>; readonly tenantId: string }): Promise<string | undefined> {
  const [tenant] = await params.services.database.select({ timezone: tenants.timezone }).from(tenants).where(eq(tenants.id, params.tenantId));
  return tenant?.timezone;
}

// Upcoming or current reservations of the number: pending or confirmed, last day today or later. The number is the identity (it signed the message).
export async function listActiveReservations(params: {
  readonly services: Pick<BotFlowServices, 'database' | 'now'>;
  readonly tenantId: string;
  readonly phone: string;
}): Promise<ReservationRow[]> {
  const timezone = await loadTimezone(params);
  if (!timezone) return [];
  const today = readLocalClock({ now: params.services.now(), timezone }).date;
  return params.services.database.select().from(reservations).where(and(
    eq(reservations.tenantId, params.tenantId), eq(reservations.requestType, 'reservation'), inArray(reservations.status, ACTIVE_STATUSES),
    sql`${canonicalPhoneSql(reservations.guestPhone)} = ${reservationPhoneOf(params.phone)}`,
    sql`COALESCE(${reservations.checkOut}, ${reservations.checkIn}) >= ${today}`,
  )).orderBy(asc(reservations.checkIn), asc(reservations.createdAt));
}

export async function findActiveReservation(params: {
  readonly services: Pick<BotFlowServices, 'database' | 'now'>;
  readonly tenantId: string;
  readonly phone: string;
  readonly code: string | undefined;
}): Promise<ReservationRow | undefined> {
  if (!params.code) return undefined;
  return (await listActiveReservations(params)).find((row) => row.code === params.code);
}
