// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import {
  copyDay, dayProblem, exceptionProblem, formatExceptionDate, suggestNextInterval, toDraftSchedule, toSchedule, PROBLEM,
} from '../../../frontend-panel/src/pages/company/businessHours/businessHoursModel';

const stored = {
  entries: [
    { weekday: 1, opensAt: '14:00', closesAt: '18:00' },
    { weekday: 1, opensAt: '08:00', closesAt: '12:00' },
    { weekday: 3, opensAt: '09:00', closesAt: '17:00' },
  ],
  exceptions: [
    { date: '2027-12-25', kind: 'closed' as const, label: 'Natal', intervals: [] },
    { date: '2020-01-01', kind: 'closed' as const, label: 'Passada', intervals: [] },
    { date: '2027-12-24', kind: 'special' as const, label: 'Véspera', intervals: [{ opensAt: '10:00', closesAt: '13:00' }] },
  ],
};

describe('hours editor model', () => {
  const draft = toDraftSchedule(stored, '2026-11-26');

  test('loads old single intervals and several intervals per day sorted; drops dates already gone', () => {
    expect(draft.days[1]?.intervals.map((interval) => interval.opensAt)).toEqual(['08:00', '14:00']);
    expect(draft.days[3]?.isOpen).toBe(true);
    expect(draft.days[0]?.isOpen).toBe(false);
    expect(draft.exceptions.map((exception) => exception.date)).toEqual(['2027-12-25', '2027-12-24']);
  });

  test('saves a flat list of intervals and exceptions sorted by date, closed ones without intervals', () => {
    const saved = toSchedule(draft);
    expect(saved.entries).toEqual([
      { weekday: 1, opensAt: '08:00', closesAt: '12:00' }, { weekday: 1, opensAt: '14:00', closesAt: '18:00' }, { weekday: 3, opensAt: '09:00', closesAt: '17:00' },
    ]);
    expect(saved.exceptions.map((exception) => exception.date)).toEqual(['2027-12-24', '2027-12-25']);
    expect(saved.exceptions[1]?.intervals).toEqual([]);
  });

  test('copy to all days / business days replaces the targets and leaves the source', () => {
    const toBusinessDays = copyDay({ days: draft.days, fromWeekday: 1, targets: [1, 2, 3, 4, 5] });
    expect(toBusinessDays[2]?.intervals).toHaveLength(2);
    expect(toBusinessDays[3]?.intervals).toHaveLength(2);
    expect(toBusinessDays[0]?.isOpen).toBe(false);
    expect(toBusinessDays[6]?.isOpen).toBe(false);
    const ids = toBusinessDays.flatMap((day) => day.intervals.map((interval) => interval.id));
    expect(new Set(ids).size).toBe(ids.length);
  });

  test('validation: inverted, unsorted, overlapping, missing and repeated date, special without interval', () => {
    const day = (intervals: { id: number; opensAt: string; closesAt: string }[]) => ({ isOpen: true, intervals });
    expect(dayProblem(day([{ id: 1, opensAt: '12:00', closesAt: '08:00' }]))).toBe(PROBLEM.INVERTED);
    expect(dayProblem(day([{ id: 1, opensAt: '14:00', closesAt: '18:00' }, { id: 2, opensAt: '08:00', closesAt: '12:00' }]))).toBe(PROBLEM.UNSORTED);
    expect(dayProblem(day([{ id: 1, opensAt: '08:00', closesAt: '13:00' }, { id: 2, opensAt: '12:00', closesAt: '18:00' }]))).toBe(PROBLEM.OVERLAPPING);
    expect(dayProblem({ isOpen: false, intervals: [{ id: 1, opensAt: '12:00', closesAt: '08:00' }] })).toBeUndefined();
    const [first, second] = draft.exceptions;
    if (!first || !second) throw new Error('fixture');
    expect(exceptionProblem({ exception: { ...first, date: '' }, all: draft.exceptions })).toBe(PROBLEM.MISSING_DATE);
    expect(exceptionProblem({ exception: { ...first, date: second.date }, all: draft.exceptions })).toBe(PROBLEM.REPEATED_DATE);
    expect(exceptionProblem({ exception: { ...second, intervals: [] }, all: draft.exceptions })).toBe(PROBLEM.MISSING_INTERVAL);
  });

  test('next interval starts an hour after the last one and stops at the daily limit', () => {
    expect(suggestNextInterval([{ id: 1, opensAt: '08:00', closesAt: '12:00' }])).toEqual({ opensAt: '13:00', closesAt: '17:00' });
    expect(suggestNextInterval([{ id: 1, opensAt: '08:00', closesAt: '22:30' }])).toBeUndefined();
    expect(formatExceptionDate('2027-12-25')).toBe('Sáb, 25/12/2027');
  });
});
