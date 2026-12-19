// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { addDaysToIso } from '@/shared/time/dates';

export type CalendarReservation = {
  readonly code: string;
  readonly title: string;
  readonly checkIn: string;
  readonly checkOut: string | null;
  readonly reservedTime: string | null;
  readonly location: string;
  readonly timezone: string;
  // Last change of the reservation; never goes back, so it is the revision counter and the DTSTAMP.
  readonly updatedAt: Date;
  // A cancelled, refused or expired reservation: the same UID with METHOD:CANCEL removes the copy the guest saved.
  readonly isCancelled?: boolean;
};

const LINE_BREAK = '\r\n';
const DEFAULT_TABLE_MINUTES = 90;

function escapeText(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

function compactDate(isoDate: string): string {
  return isoDate.replaceAll('-', '');
}

function compactDateTime(params: { readonly isoDate: string; readonly time: string; readonly addMinutes?: number }): string {
  const [hours = 0, minutes = 0] = params.time.split(':').map(Number);
  const total = hours * 60 + minutes + (params.addMinutes ?? 0);
  const dayShift = Math.floor(total / 1440);
  const day = dayShift > 0 ? addDaysToIso({ isoDate: params.isoDate, days: dayShift }) : params.isoDate;
  const inDay = total % 1440;
  return `${compactDate(day)}T${String(Math.floor(inDay / 60)).padStart(2, '0')}${String(inDay % 60).padStart(2, '0')}00`;
}

// SEQUENCE only has to never decrease for the same UID: the whole seconds of the reservation's last update (about 1.8e9, inside the 32-bit range) do that without a new column.
export function calendarSequenceOf(updatedAt: Date): number {
  return Math.floor(updatedAt.getTime() / 1000);
}

function compactUtc(date: Date): string {
  return `${date.toISOString().slice(0, 19).replace(/[-:]/g, '')}Z`;
}

// All-day event for a stay (checkout day is exclusive in iCalendar); a table booking gets a timed event.
export function buildReservationCalendar(reservation: CalendarReservation): string {
  const timing = reservation.reservedTime
    ? [
      `DTSTART;TZID=${reservation.timezone}:${compactDateTime({ isoDate: reservation.checkIn, time: reservation.reservedTime })}`,
      `DTEND;TZID=${reservation.timezone}:${compactDateTime({ isoDate: reservation.checkIn, time: reservation.reservedTime, addMinutes: DEFAULT_TABLE_MINUTES })}`,
    ]
    : [`DTSTART;VALUE=DATE:${compactDate(reservation.checkIn)}`, `DTEND;VALUE=DATE:${compactDate(reservation.checkOut ?? addDaysToIso({ isoDate: reservation.checkIn, days: 1 }))}`];
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Ada Technology//Reservada//PT-BR', 'CALSCALE:GREGORIAN', `METHOD:${reservation.isCancelled ? 'CANCEL' : 'PUBLISH'}`, 'BEGIN:VEVENT',
    `UID:${reservation.code}@reservada`, `SEQUENCE:${calendarSequenceOf(reservation.updatedAt)}`, `DTSTAMP:${compactUtc(reservation.updatedAt)}`,
    `STATUS:${reservation.isCancelled ? 'CANCELLED' : 'CONFIRMED'}`, `SUMMARY:${escapeText(reservation.title)}`, ...timing,
    ...(reservation.location ? [`LOCATION:${escapeText(reservation.location)}`] : []),
    'END:VEVENT', 'END:VCALENDAR', '',
  ].join(LINE_BREAK);
}
