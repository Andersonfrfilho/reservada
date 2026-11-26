// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useMemo, useState } from 'react';

import { getBusinessHours, saveBusinessHours } from '@/api/botApi';
import { errorMessage } from '@/api/http';
import { useResource } from '@/hooks/useResource';
import { toIso, today } from '@/ui/dateRange/dateHelpers';

import {
  BUSINESS_DAYS, DEFAULT_INTERVAL, WEEKDAY_COUNT, copyDay, createId, hasProblems, sortExceptions, sortIntervals, toDraftSchedule, toSchedule,
  type ExceptionDraft, type IntervalDraft, type ScheduleDraft,
} from './businessHoursModel';

export type CopyScope = 'all' | 'business-days';

function emptyDraft(): ScheduleDraft {
  return toDraftSchedule({ entries: [], exceptions: [] }, '');
}

function newInterval(): IntervalDraft {
  return { id: createId(), ...DEFAULT_INTERVAL };
}

// State and actions of the hours editor; the components only render what it exposes.
export function useBusinessHoursForm(params: { readonly onSaved: () => void; readonly onFailed: (message: string) => void }) {
  const resource = useResource(getBusinessHours, []);
  const [draft, setDraft] = useState<ScheduleDraft>(emptyDraft);
  const [savedKey, setSavedKey] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!resource.data) return;
    const next = toDraftSchedule(resource.data, toIso(today()));
    setDraft(next);
    setSavedKey(JSON.stringify(toSchedule(next)));
  }, [resource.data]);

  const isDirty = useMemo(() => JSON.stringify(toSchedule(draft)) !== savedKey, [draft, savedKey]);
  const isInvalid = useMemo(() => hasProblems(draft), [draft]);

  function setDays(update: (days: ScheduleDraft['days']) => ScheduleDraft['days']): void {
    setDraft((current) => ({ ...current, days: update(current.days) }));
  }

  function toggleDay(weekday: number, isOpen: boolean): void {
    setDays((days) => days.map((day, index) => {
      if (index !== weekday) return day;
      return { isOpen, intervals: isOpen && day.intervals.length === 0 ? [newInterval()] : day.intervals };
    }));
  }

  function setDayIntervals(weekday: number, intervals: readonly IntervalDraft[]): void {
    setDays((days) => days.map((day, index) => (index === weekday ? { ...day, intervals: sortIntervals(intervals) } : day)));
  }

  function copyToDays(weekday: number, scope: CopyScope): void {
    const targets = scope === 'all' ? Array.from({ length: WEEKDAY_COUNT }, (_unused, index) => index) : [...BUSINESS_DAYS];
    setDays((days) => copyDay({ days, fromWeekday: weekday, targets }));
  }

  function addException(): void {
    setDraft((current) => ({ ...current, exceptions: [...current.exceptions, { id: createId(), date: '', kind: 'closed', label: '', intervals: [] }] }));
  }

  function patchException(id: number, change: Partial<Omit<ExceptionDraft, 'id'>>): void {
    setDraft((current) => {
      const patched = current.exceptions.map((exception) => {
        if (exception.id !== id) return exception;
        const next = { ...exception, ...change };
        const needsInterval = next.kind === 'special' && next.intervals.length === 0;
        return { ...next, intervals: needsInterval ? [newInterval()] : sortIntervals(next.intervals) };
      });
      return { ...current, exceptions: sortExceptions(patched) };
    });
  }

  function removeException(id: number): void {
    setDraft((current) => ({ ...current, exceptions: current.exceptions.filter((exception) => exception.id !== id) }));
  }

  async function save(): Promise<void> {
    if (isInvalid) return;
    setIsSaving(true);
    try {
      const saved = await saveBusinessHours(toSchedule(draft));
      resource.setData(saved);
      params.onSaved();
    } catch (caught) {
      params.onFailed(errorMessage(caught));
    } finally {
      setIsSaving(false);
    }
  }

  return { resource, draft, isDirty, isInvalid, isSaving, toggleDay, setDayIntervals, copyToDays, addException, patchException, removeException, save };
}
