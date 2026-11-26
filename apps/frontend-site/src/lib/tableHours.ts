// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { BusinessInterval, PublicBusinessHours } from '../api/types';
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

export function describeOpenIntervals(params: { readonly hours: PublicBusinessHours | undefined; readonly date: Date }): string {
  return listOpenIntervals(params).map((interval) => `${interval.opensAt} às ${interval.closesAt}`).join(' e ');
}
