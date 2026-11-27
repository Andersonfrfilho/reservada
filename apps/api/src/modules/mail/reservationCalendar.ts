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

// All-day event for a stay (checkout day is exclusive in iCalendar); a table booking gets a timed event.
export function buildReservationCalendar(reservation: CalendarReservation): string {
  const timing = reservation.reservedTime
    ? [
      `DTSTART;TZID=${reservation.timezone}:${compactDateTime({ isoDate: reservation.checkIn, time: reservation.reservedTime })}`,
      `DTEND;TZID=${reservation.timezone}:${compactDateTime({ isoDate: reservation.checkIn, time: reservation.reservedTime, addMinutes: DEFAULT_TABLE_MINUTES })}`,
    ]
    : [`DTSTART;VALUE=DATE:${compactDate(reservation.checkIn)}`, `DTEND;VALUE=DATE:${compactDate(reservation.checkOut ?? addDaysToIso({ isoDate: reservation.checkIn, days: 1 }))}`];
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Ada Technology//Reservada//PT-BR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'BEGIN:VEVENT',
    `UID:${reservation.code}@reservada`, `SUMMARY:${escapeText(reservation.title)}`, ...timing,
    ...(reservation.location ? [`LOCATION:${escapeText(reservation.location)}`] : []),
    'END:VEVENT', 'END:VCALENDAR', '',
  ].join(LINE_BREAK);
}
