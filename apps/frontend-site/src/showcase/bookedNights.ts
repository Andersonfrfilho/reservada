// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { BookedRange } from '../api/types';
import { addDays, parseIso, toIso } from './stayDates';

export const BOOKED_WINDOW_DAYS = 390;

export type BlockedDays = ReadonlySet<string>;
export const NO_BLOCKED_DAYS: BlockedDays = new Set();

export function expandBookedRanges(ranges: readonly BookedRange[]): BlockedDays {
  const days = new Set<string>();
  for (const range of ranges) {
    const end = parseIso(range.to);
    for (let day = parseIso(range.from); day !== undefined && end !== undefined && day < end; day = addDays(day, 1)) days.add(toIso(day));
  }
  return days;
}

// A stay holds nights [checkIn, checkOut); an event holds every day from its start through its (inclusive) last day.
export function crossesBlockedDays(params: { readonly checkIn: Date; readonly checkOut: Date | undefined; readonly blocked: BlockedDays; readonly isInclusive: boolean }): boolean {
  const { checkIn, checkOut, blocked, isInclusive } = params;
  if (blocked.size === 0) return false;
  const last = checkOut ?? checkIn;
  for (let day = checkIn; day < last || day.getTime() === last.getTime(); day = addDays(day, 1)) {
    const isEndDay = day.getTime() === last.getTime();
    if (isEndDay && !isInclusive && checkOut !== undefined) return false;
    if (blocked.has(toIso(day))) return true;
  }
  return false;
}

// The latest selectable end after `checkIn`: the check-out may be the first held night (the guest leaves that morning);
// an event's last day must stay before the first held day.
export function lastSelectableEnd(params: { readonly checkIn: Date; readonly blocked: BlockedDays; readonly isInclusive: boolean }): Date | undefined {
  const { checkIn, blocked, isInclusive } = params;
  if (blocked.size === 0) return undefined;
  const lastHeld = [...blocked].sort().at(-1) ?? '';
  for (let day = addDays(checkIn, 1); toIso(day) <= lastHeld; day = addDays(day, 1)) {
    if (blocked.has(toIso(day))) return isInclusive ? addDays(day, -1) : day;
  }
  return undefined;
}
