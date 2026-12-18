// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { t } from '../i18n/messages';

const ICS_LINE_LIMIT = 74;
const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;

export type StayCalendarParams = {
  readonly code: string;
  readonly packageName: string | null;
  readonly checkIn: string;
  readonly checkOut: string | null;
  readonly guests: number;
  // Last change of the reservation (the API's updated_at): the DTSTAMP and, in whole seconds, the SEQUENCE, the same as the API's .ics so a re-import replaces the saved copy.
  readonly updatedAt: Date;
  // Cancelled, refused or expired: the same UID with METHOD:CANCEL removes the copy the guest saved.
  readonly isCancelled?: boolean;
  readonly siteName: string;
  readonly locationLabel: string;
};

function formatUtcStamp(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

export function toBasicDate(isoDate: string): string {
  return isoDate.replace(/-/g, '');
}

// All-day events end on an exclusive date, so the check-out day is covered by ending on the day after it.
export function dayAfter(isoDate: string): string {
  const match = ISO_DATE_PATTERN.exec(isoDate);
  if (match === null) return isoDate;
  const next = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) + DAY_MS);
  return next.toISOString().slice(0, 10);
}

function escapeIcsText(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

function foldIcsLine(line: string): string {
  const encoder = new TextEncoder();
  const chunks: string[] = [];
  let current = '';
  for (const character of line) {
    if (encoder.encode(current + character).length > ICS_LINE_LIMIT) {
      chunks.push(current);
      current = '';
    }
    current += character;
  }
  chunks.push(current);
  return chunks.join('\r\n ');
}

export function describeStayEvent(params: StayCalendarParams): { readonly title: string; readonly description: string; readonly location: string } {
  return {
    title: `${params.siteName} · ${params.packageName ?? t('account.calendar.stay')}`,
    description: t('account.calendar.description', { guests: params.guests, code: params.code }),
    location: params.locationLabel === '' ? params.siteName : `${params.siteName}, ${params.locationLabel}`,
  };
}

export const CANCELLED_STATUSES: ReadonlySet<string> = new Set(['cancelled', 'refused', 'expired']);

// Same rule as the API's calendarSequenceOf: whole seconds of the last update never go back for one UID.
export function calendarSequenceOf(updatedAt: Date): number {
  return Math.floor(updatedAt.getTime() / 1000);
}

// Only the reservation code, package and party size go into the file: no name, phone or e-mail of the guest.
export function buildStayIcs(params: StayCalendarParams): string {
  const { title, description, location } = describeStayEvent(params);
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Ada Technology//Reservada//PT-BR', 'CALSCALE:GREGORIAN', `METHOD:${params.isCancelled === true ? 'CANCEL' : 'PUBLISH'}`, 'BEGIN:VEVENT',
    `UID:${params.code}@reservada`,
    `SEQUENCE:${calendarSequenceOf(params.updatedAt)}`,
    `DTSTAMP:${formatUtcStamp(params.updatedAt)}`,
    `STATUS:${params.isCancelled === true ? 'CANCELLED' : 'CONFIRMED'}`,
    `DTSTART;VALUE=DATE:${toBasicDate(params.checkIn)}`,
    `DTEND;VALUE=DATE:${toBasicDate(dayAfter(params.checkOut ?? params.checkIn))}`,
    `SUMMARY:${escapeIcsText(title)}`,
    `DESCRIPTION:${escapeIcsText(description)}`,
    `LOCATION:${escapeIcsText(location)}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-P1D', `DESCRIPTION:${escapeIcsText(t('account.calendar.reminder', { siteName: params.siteName }))}`, 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR',
  ];
  return `${lines.map(foldIcsLine).join('\r\n')}\r\n`;
}
