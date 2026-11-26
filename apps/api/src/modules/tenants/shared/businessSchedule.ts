// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { BusinessException, BusinessHoursEntry } from '@/infra/database/schema';
import { minutesFromTime, readLocalClock, weekdayOf } from '@/shared/time/dates';

export type BusinessInterval = { readonly opensAt: string; readonly closesAt: string };

export type ResolvedBusinessDay = {
  readonly date: string;
  readonly weekday: number;
  readonly isClosed: boolean;
  readonly source: 'weekly' | 'exception';
  readonly label: string;
  readonly intervals: readonly BusinessInterval[];
};

export const INTERVAL_PROBLEM = {
  INVERTED: 'O fechamento precisa ser depois da abertura',
  UNSORTED: 'Os horários do dia precisam estar em ordem',
  OVERLAPPING: 'Os horários do dia não podem se sobrepor',
} as const;

export type IntervalProblem = (typeof INTERVAL_PROBLEM)[keyof typeof INTERVAL_PROBLEM];

// First problem of one day's list: start before end, ascending order, no overlap (touching ends are fine).
export function findIntervalProblem(intervals: readonly BusinessInterval[]): IntervalProblem | undefined {
  for (const interval of intervals) {
    if (interval.opensAt >= interval.closesAt) return INTERVAL_PROBLEM.INVERTED;
  }
  for (let index = 1; index < intervals.length; index += 1) {
    const previous = intervals[index - 1];
    const current = intervals[index];
    if (!previous || !current) continue;
    if (current.opensAt < previous.opensAt) return INTERVAL_PROBLEM.UNSORTED;
    if (current.opensAt < previous.closesAt) return INTERVAL_PROBLEM.OVERLAPPING;
  }
  return undefined;
}

export function sortIntervals<TInterval extends BusinessInterval>(intervals: readonly TInterval[]): TInterval[] {
  return [...intervals].sort((left, right) => left.opensAt.localeCompare(right.opensAt) || left.closesAt.localeCompare(right.closesAt));
}

export function intervalsOfWeekday(params: { readonly entries: readonly BusinessHoursEntry[]; readonly weekday: number }): BusinessInterval[] {
  const matching = params.entries.filter((entry) => entry.weekday === params.weekday);
  return sortIntervals(matching).map(({ opensAt, closesAt }) => ({ opensAt, closesAt }));
}

// Exception for the date wins over the weekly intervals; "closed" has no intervals.
export function resolveBusinessDay(params: {
  readonly entries: readonly BusinessHoursEntry[];
  readonly exceptions: readonly BusinessException[];
  readonly date: string;
}): ResolvedBusinessDay {
  const weekday = weekdayOf(params.date);
  const exception = params.exceptions.find((candidate) => candidate.date === params.date);
  if (exception) {
    const intervals = exception.kind === 'closed' ? [] : sortIntervals(exception.intervals).map(({ opensAt, closesAt }) => ({ opensAt, closesAt }));
    return { date: params.date, weekday, isClosed: intervals.length === 0, source: 'exception', label: exception.label, intervals };
  }
  const intervals = intervalsOfWeekday({ entries: params.entries, weekday });
  return { date: params.date, weekday, isClosed: intervals.length === 0, source: 'weekly', label: '', intervals };
}

// Open at the instant: the end of an interval is exclusive, so 12:00 is closed for 08:00–12:00.
export function isOpenAt(params: {
  readonly entries: readonly BusinessHoursEntry[];
  readonly exceptions: readonly BusinessException[];
  readonly timezone: string;
  readonly now: Date;
}): boolean {
  const clock = readLocalClock({ now: params.now, timezone: params.timezone });
  const day = resolveBusinessDay({ entries: params.entries, exceptions: params.exceptions, date: clock.date });
  return day.intervals.some((interval) => clock.minutesOfDay >= minutesFromTime(interval.opensAt) && clock.minutesOfDay < minutesFromTime(interval.closesAt));
}
