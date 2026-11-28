// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { BusinessInterval, PublicBusinessHours, SiteTablePeriod } from '../api/types';
import { toIso } from '../showcase/stayDates';

const SLOT_MINUTES = 30;
const FALLBACK_INTERVAL: BusinessInterval = { opensAt: '11:00', closesAt: '22:00' };

function toMinutes(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return (hours ?? 0) * 60 + (minutes ?? 0);
}

function toTime(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

// The only place the booking dialogs read the restaurant hours: the resolved day from the API (weekly intervals plus
// date exceptions), then the weekly pattern beyond the fetched window. No hours configured means 11:00 to 22:00.
export function listOpenIntervals(params: { readonly hours: PublicBusinessHours | undefined; readonly date: Date }): readonly BusinessInterval[] {
  const { hours } = params;
  if (hours === undefined) return [FALLBACK_INTERVAL];
  const resolved = hours.days.find((day) => day.date === toIso(params.date));
  if (resolved !== undefined) return resolved.intervals;
  const hasAnyHours = hours.weekly.some((day) => day.intervals.length > 0);
  if (!hasAnyHours) return [FALLBACK_INTERVAL];
  return hours.weekly.find((day) => day.weekday === params.date.getDay())?.intervals ?? [];
}

export function isClosedOn(params: { readonly hours: PublicBusinessHours | undefined; readonly date: Date }): boolean {
  return listOpenIntervals(params).length === 0;
}

// Half-hour slots inside the intervals; on today only the ones still ahead.
export function listTimeSlots(params: { readonly hours: PublicBusinessHours | undefined; readonly date: Date; readonly now: Date }): readonly string[] {
  const isToday = toIso(params.date) === toIso(params.now);
  const earliest = isToday ? params.now.getHours() * 60 + params.now.getMinutes() : -1;
  const slots: string[] = [];
  for (const interval of listOpenIntervals(params)) {
    for (let minutes = toMinutes(interval.opensAt); minutes < toMinutes(interval.closesAt); minutes += SLOT_MINUTES) {
      if (minutes > earliest) slots.push(toTime(minutes));
    }
  }
  return slots;
}

export type TimePeriod = { readonly label: string; readonly times: readonly string[] };

// The periods the guest picks from: the company's own (only times inside the open hours, on that weekday, still ahead today),
// or every half hour in one unnamed period when none are configured.
export function listTimePeriods(params: { readonly hours: PublicBusinessHours | undefined; readonly date: Date; readonly now: Date; readonly configured: readonly SiteTablePeriod[] | undefined }): readonly TimePeriod[] {
  const { configured, date, now } = params;
  if (configured === undefined || configured.length === 0) return [{ label: '', times: listTimeSlots(params) }];
  const intervals = listOpenIntervals(params);
  const earliest = toIso(date) === toIso(now) ? now.getHours() * 60 + now.getMinutes() : -1;
  const isOpen = (time: string): boolean => intervals.some((interval) => toMinutes(time) >= toMinutes(interval.opensAt) && toMinutes(time) < toMinutes(interval.closesAt));
  return configured
    .filter((period) => period.weekdays === undefined || period.weekdays.length === 0 || period.weekdays.includes(date.getDay()))
    .map((period) => ({ label: period.label, times: period.times.filter((time) => isOpen(time) && toMinutes(time) > earliest) }))
    .filter((period) => period.times.length > 0);
}

export function describeOpenIntervals(params: { readonly hours: PublicBusinessHours | undefined; readonly date: Date }): string {
  return listOpenIntervals(params).map((interval) => `${interval.opensAt} às ${interval.closesAt}`).join(' e ');
}
