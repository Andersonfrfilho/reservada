// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { dayAfter, describeStayEvent, toBasicDate, type StayCalendarParams } from './stayCalendar';

const TABLE_DURATION_MS = 2 * 3_600_000;
const TIME_PATTERN = /^(\d{1,2}):(\d{2})$/;
const GOOGLE_RENDER_URL = 'https://calendar.google.com/calendar/render';
const OUTLOOK_COMPOSE_URL = 'https://outlook.live.com/calendar/0/deeplink/compose';

export type StayCalendarLinkParams = StayCalendarParams & { readonly reservedTime: string | null };

type StaySchedule = { readonly isAllDay: boolean; readonly start: string; readonly end: string };

function formatLocalStamp(date: Date): string {
  return date.toISOString().slice(0, 19);
}

// A table with a time is a 2 hour event; a stay is all-day through the check-out day (exclusive end = next day).
function buildSchedule(params: StayCalendarLinkParams): StaySchedule {
  const time = params.reservedTime === null ? null : TIME_PATTERN.exec(params.reservedTime);
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(params.checkIn);
  if (time === null || day === null) return { isAllDay: true, start: params.checkIn, end: dayAfter(params.checkOut ?? params.checkIn) };
  const start = new Date(Date.UTC(Number(day[1]), Number(day[2]) - 1, Number(day[3]), Number(time[1]), Number(time[2])));
  return { isAllDay: false, start: formatLocalStamp(start), end: formatLocalStamp(new Date(start.getTime() + TABLE_DURATION_MS)) };
}

function toGoogleDate(value: string): string {
  return value.includes('T') ? value.replace(/[-:]/g, '') : toBasicDate(value);
}

export function buildGoogleCalendarUrl(params: StayCalendarLinkParams): string {
  const { title, description, location } = describeStayEvent(params);
  const schedule = buildSchedule(params);
  const query = new URLSearchParams({ action: 'TEMPLATE', text: title, dates: `${toGoogleDate(schedule.start)}/${toGoogleDate(schedule.end)}`, details: description, location });
  return `${GOOGLE_RENDER_URL}?${query.toString()}`;
}

export function buildOutlookCalendarUrl(params: StayCalendarLinkParams): string {
  const { title, description, location } = describeStayEvent(params);
  const schedule = buildSchedule(params);
  const query = new URLSearchParams({
    path: '/calendar/action/compose', rru: 'addevent', subject: title, startdt: schedule.start, enddt: schedule.end,
    allday: schedule.isAllDay ? 'true' : 'false', body: description, location,
  });
  return `${OUTLOOK_COMPOSE_URL}?${query.toString()}`;
}
