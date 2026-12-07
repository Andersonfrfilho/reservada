// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { addDaysToIso } from '@/shared/time/dates';

const EVENT_DESCRIPTION: Readonly<Record<string, (params: { readonly guests: number; readonly code: string }) => string>> = {
  'pt-BR': ({ guests, code }) => `${guests} ${guests === 1 ? 'pessoa' : 'pessoas'}. Reserva ${code}.`,
  en: ({ guests, code }) => `${guests} ${guests === 1 ? 'guest' : 'guests'}. Reservation ${code}.`,
  es: ({ guests, code }) => `${guests} ${guests === 1 ? 'persona' : 'personas'}. Reserva ${code}.`,
  'zh-CN': ({ guests, code }) => `${guests} 位。预订 ${code}。`,
};

export function describeCalendarEvent(params: { readonly code: string; readonly guests: number; readonly locale: string }): string {
  return (EVENT_DESCRIPTION[params.locale] ?? EVENT_DESCRIPTION['pt-BR']!)({ guests: params.guests, code: params.code });
}

const TABLE_DURATION_MINUTES = 120;
const GOOGLE_RENDER_URL = 'https://calendar.google.com/calendar/render';
const OUTLOOK_COMPOSE_URL = 'https://outlook.live.com/calendar/0/deeplink/compose';
const MINUTES_PER_DAY = 1440;

export type CalendarLinkReservation = {
  readonly code: string;
  readonly title: string;
  readonly description: string;
  readonly location: string;
  readonly checkIn: string;
  readonly checkOut: string | null;
  readonly reservedTime: string | null;
};

type Schedule = { readonly isAllDay: boolean; readonly start: string; readonly end: string };

function localStamp(params: { readonly isoDate: string; readonly minutes: number }): string {
  const day = params.minutes >= MINUTES_PER_DAY ? addDaysToIso({ isoDate: params.isoDate, days: Math.floor(params.minutes / MINUTES_PER_DAY) }) : params.isoDate;
  const inDay = params.minutes % MINUTES_PER_DAY;
  const time = `${String(Math.floor(inDay / 60)).padStart(2, '0')}:${String(inDay % 60).padStart(2, '0')}:00`;
  return `${day}T${time}`;
}

// A stay is all-day through the check-out day (the end of an all-day event is exclusive, so it is the day after); a table with a time lasts 2 hours.
function buildSchedule(reservation: CalendarLinkReservation): Schedule {
  const time = reservation.reservedTime === null ? null : /^(\d{1,2}):(\d{2})$/.exec(reservation.reservedTime);
  if (time === null) return { isAllDay: true, start: reservation.checkIn, end: addDaysToIso({ isoDate: reservation.checkOut ?? reservation.checkIn, days: 1 }) };
  const start = Number(time[1]) * 60 + Number(time[2]);
  return { isAllDay: false, start: localStamp({ isoDate: reservation.checkIn, minutes: start }), end: localStamp({ isoDate: reservation.checkIn, minutes: start + TABLE_DURATION_MINUTES }) };
}

function compact(value: string): string {
  return value.replace(/[-:]/g, '');
}

// Only the title, dates, place and reservation code go in the link: no name, phone or e-mail of the guest.
export function buildGoogleCalendarLink(reservation: CalendarLinkReservation): string {
  const schedule = buildSchedule(reservation);
  const query = new URLSearchParams({ action: 'TEMPLATE', text: reservation.title, dates: `${compact(schedule.start)}/${compact(schedule.end)}`, details: reservation.description, location: reservation.location });
  return `${GOOGLE_RENDER_URL}?${query.toString()}`;
}

export function buildOutlookCalendarLink(reservation: CalendarLinkReservation): string {
  const schedule = buildSchedule(reservation);
  const query = new URLSearchParams({
    path: '/calendar/action/compose', rru: 'addevent', subject: reservation.title, startdt: schedule.start, enddt: schedule.end,
    allday: schedule.isAllDay ? 'true' : 'false', body: reservation.description, location: reservation.location,
  });
  return `${OUTLOOK_COMPOSE_URL}?${query.toString()}`;
}
