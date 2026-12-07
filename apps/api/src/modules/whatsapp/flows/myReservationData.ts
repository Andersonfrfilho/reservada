// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, asc, eq, inArray, sql } from 'drizzle-orm';

import { reservations, tenants } from '@/infra/database/schema';
import type { ReservationRow } from '@/modules/reservations/reservation.types';
import { canonicalPhoneSql, reservationPhoneOf } from '@/shared/text/formatters';
import { readLocalClock } from '@/shared/time/dates';
import { monthAbbreviations, summaryText } from '@/modules/bot/shared/botSummaryText';

import type { BotFlowServices } from './botFlow.types';

const ACTIVE_STATUSES = ['pending', 'awaiting_payment', 'payment_confirming', 'confirmed'];

export function reservationKindLabel(kind: string): string {
  if (kind === 'lodging') return summaryText('lodging');
  if (kind === 'event') return summaryText('event');
  return kind === 'restaurant' ? summaryText('tableAtRestaurant') : kind;
}

export function statusWord(status: string): string {
  if (status === 'awaiting_payment') return summaryText('statusAwaitingPayment');
  if (status === 'pending') return summaryText('statusPending');
  if (status === 'payment_confirming') return summaryText('statusPaymentConfirming');
  return status === 'confirmed' ? summaryText('statusConfirmed') : status;
}

function shortDate(isoDate: string): { readonly day: number; readonly month: number } {
  const [, month, day] = isoDate.split('-');
  return { day: Number(day), month: Number(month) };
}

// "4–6 dez", "28 nov–2 dez" or "4 dez" for a single day.
export function describeShortRange(params: { readonly checkIn: string; readonly checkOut: string | null }): string {
  const start = shortDate(params.checkIn);
  const months = monthAbbreviations();
  const monthName = (month: number): string => months[month - 1] ?? '';
  if (!params.checkOut || params.checkOut === params.checkIn) return `${start.day} ${monthName(start.month)}`;
  const end = shortDate(params.checkOut);
  return start.month === end.month
    ? `${start.day}–${end.day} ${monthName(end.month)}`
    : `${start.day} ${monthName(start.month)}–${end.day} ${monthName(end.month)}`;
}

export function describeReservationWhen(row: Pick<ReservationRow, 'kind' | 'checkIn' | 'checkOut' | 'reservedTime'>): string {
  if (row.kind === 'restaurant') return `${describeShortRange({ checkIn: row.checkIn, checkOut: null })}${row.reservedTime ? ` ${summaryText('at')} ${row.reservedTime}`.replace('  ', ' ') : ''}`;
  return describeShortRange({ checkIn: row.checkIn, checkOut: row.checkOut });
}

export function describeReservationPackage(row: Pick<ReservationRow, 'kind' | 'packageName'>): string {
  return row.packageName ?? (row.kind === 'restaurant' ? summaryText('tableAtRestaurant').replace(/^\S+ /u, '') : summaryText('toBeArranged'));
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
