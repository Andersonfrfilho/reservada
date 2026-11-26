// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { BusinessException, BusinessSchedule } from '../../../api/types';

export type IntervalDraft = { readonly id: number; readonly opensAt: string; readonly closesAt: string };
export type DayDraft = { readonly isOpen: boolean; readonly intervals: readonly IntervalDraft[] };
export type ExceptionDraft = {
  readonly id: number;
  readonly date: string;
  readonly kind: 'closed' | 'special';
  readonly label: string;
  readonly intervals: readonly IntervalDraft[];
};
export type ScheduleDraft = { readonly days: readonly DayDraft[]; readonly exceptions: readonly ExceptionDraft[] };

export const DEFAULT_INTERVAL = { opensAt: '08:00', closesAt: '18:00' } as const;
export const WEEKDAY_COUNT = 7;
export const MAXIMUM_INTERVALS_PER_DAY = 6;
export const BUSINESS_DAYS = [1, 2, 3, 4, 5] as const;
const LATEST_START = '22:00';
const END_OF_DAY = '23:59';

export const PROBLEM = {
  INVERTED: 'O fechamento precisa ser depois da abertura.',
  UNSORTED: 'Coloque os horários em ordem.',
  OVERLAPPING: 'Os horários não podem se sobrepor.',
  MISSING_DATE: 'Escolha a data.',
  REPEATED_DATE: 'Essa data já está na lista.',
  MISSING_INTERVAL: 'Informe ao menos um horário.',
} as const;

let nextId = 1;
export function createId(): number {
  nextId += 1;
  return nextId;
}

function toDraft(interval: { opensAt: string; closesAt: string }): IntervalDraft {
  return { id: createId(), opensAt: interval.opensAt, closesAt: interval.closesAt };
}

export function sortIntervals(intervals: readonly IntervalDraft[]): IntervalDraft[] {
  return [...intervals].sort((left, right) => left.opensAt.localeCompare(right.opensAt) || left.closesAt.localeCompare(right.closesAt));
}

function addMinutes(time: string, minutes: number): string {
  const [hours = 0, mins = 0] = time.split(':').map(Number);
  const total = Math.min(hours * 60 + mins + minutes, 23 * 60 + 59);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

// Next interval starts an hour after the last one ends and runs four hours (or until the end of the day).
export function suggestNextInterval(intervals: readonly IntervalDraft[]): { opensAt: string; closesAt: string } | undefined {
  if (intervals.length >= MAXIMUM_INTERVALS_PER_DAY) return undefined;
  const last = sortIntervals(intervals).at(-1);
  if (!last) return { ...DEFAULT_INTERVAL };
  const opensAt = addMinutes(last.closesAt, 60);
  if (opensAt > LATEST_START) return undefined;
  return { opensAt, closesAt: addMinutes(opensAt, 240) > END_OF_DAY ? END_OF_DAY : addMinutes(opensAt, 240) };
}

export function findProblem(intervals: readonly IntervalDraft[]): string | undefined {
  for (const interval of intervals) {
    if (!interval.opensAt || !interval.closesAt || interval.opensAt >= interval.closesAt) return PROBLEM.INVERTED;
  }
  for (let index = 1; index < intervals.length; index += 1) {
    const previous = intervals[index - 1];
    const current = intervals[index];
    if (!previous || !current) continue;
    if (current.opensAt < previous.opensAt) return PROBLEM.UNSORTED;
    if (current.opensAt < previous.closesAt) return PROBLEM.OVERLAPPING;
  }
  return undefined;
}

export function toDraftSchedule(schedule: BusinessSchedule, todayIso: string): ScheduleDraft {
  const days = Array.from({ length: WEEKDAY_COUNT }, (_unused, weekday): DayDraft => {
    const intervals = schedule.entries.filter((entry) => entry.weekday === weekday).map(toDraft);
    return { isOpen: intervals.length > 0, intervals: sortIntervals(intervals) };
  });
  // Dates already gone have no effect, so they are not carried into the editor.
  const exceptions = schedule.exceptions.filter((exception) => exception.date >= todayIso).map((exception): ExceptionDraft => ({
    id: createId(), date: exception.date, kind: exception.kind, label: exception.label, intervals: sortIntervals(exception.intervals.map(toDraft)),
  }));
  return { days, exceptions };
}

export function toSchedule(draft: ScheduleDraft): BusinessSchedule {
  const entries = draft.days.flatMap((day, weekday) => (day.isOpen ? day.intervals.map(({ opensAt, closesAt }) => ({ weekday, opensAt, closesAt })) : []));
  const exceptions: BusinessException[] = draft.exceptions.map((exception) => ({
    date: exception.date,
    kind: exception.kind,
    label: exception.label.trim(),
    intervals: exception.kind === 'special' ? exception.intervals.map(({ opensAt, closesAt }) => ({ opensAt, closesAt })) : [],
  }));
  return { entries, exceptions: exceptions.sort((left, right) => left.date.localeCompare(right.date)) };
}

// Copies one day's opening (or its closed state) onto the target days, with new interval ids.
export function copyDay(params: { readonly days: readonly DayDraft[]; readonly fromWeekday: number; readonly targets: readonly number[] }): DayDraft[] {
  const source = params.days[params.fromWeekday];
  if (!source) return [...params.days];
  return params.days.map((day, weekday) => (weekday !== params.fromWeekday && params.targets.includes(weekday)
    ? { isOpen: source.isOpen, intervals: source.intervals.map(toDraft) }
    : day));
}

export function dayProblem(day: DayDraft): string | undefined {
  return day.isOpen ? findProblem(day.intervals) : undefined;
}

export function exceptionProblem(params: { readonly exception: ExceptionDraft; readonly all: readonly ExceptionDraft[] }): string | undefined {
  const { exception, all } = params;
  if (!exception.date) return PROBLEM.MISSING_DATE;
  if (all.some((other) => other.id !== exception.id && other.date === exception.date)) return PROBLEM.REPEATED_DATE;
  if (exception.kind === 'closed') return undefined;
  if (exception.intervals.length === 0) return PROBLEM.MISSING_INTERVAL;
  return findProblem(exception.intervals);
}

export function hasProblems(draft: ScheduleDraft): boolean {
  return draft.days.some((day) => dayProblem(day) !== undefined)
    || draft.exceptions.some((exception) => exceptionProblem({ exception, all: draft.exceptions }) !== undefined);
}

export function sortExceptions(exceptions: readonly ExceptionDraft[]): ExceptionDraft[] {
  return [...exceptions].sort((left, right) => (left.date || '9999').localeCompare(right.date || '9999'));
}

const WEEKDAY_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'] as const;

export function formatExceptionDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-');
  const weekday = new Date(`${isoDate}T12:00:00Z`).getUTCDay();
  return `${WEEKDAY_SHORT[weekday]}, ${day}/${month}/${year}`;
}
