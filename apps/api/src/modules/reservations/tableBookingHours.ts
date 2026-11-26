// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { BusinessException, BusinessHoursEntry } from '@/infra/database/schema';
import { resolveBusinessDay } from '@/modules/tenants/shared/businessSchedule';
import { minutesFromTime } from '@/shared/time/dates';

export type OpenWindow = { readonly opensAt: string; readonly closesAt: string };

// The only place table booking reads the tenant hours: weekly intervals plus date exceptions (tenant.businessExceptions).
// No configured hours means the restaurant is not restricted.
export function listOpenWindows(params: { readonly businessHours: readonly BusinessHoursEntry[]; readonly exceptions?: readonly BusinessException[]; readonly date: string }): readonly OpenWindow[] | undefined {
  const hasException = params.exceptions?.some((exception) => exception.date === params.date) ?? false;
  if (params.businessHours.length === 0 && !hasException) return undefined;
  return resolveBusinessDay({ entries: params.businessHours, exceptions: params.exceptions ?? [], date: params.date }).intervals;
}

export type TableSlotCheck = 'ok' | 'closed-day' | 'outside-hours';

export function checkTableSlot(params: { readonly businessHours: readonly BusinessHoursEntry[]; readonly exceptions?: readonly BusinessException[]; readonly date: string; readonly time: string }): TableSlotCheck {
  const windows = listOpenWindows(params);
  if (windows === undefined) return 'ok';
  if (windows.length === 0) return 'closed-day';
  const minutes = minutesFromTime(params.time);
  const isInside = windows.some((window) => minutes >= minutesFromTime(window.opensAt) && minutes < minutesFromTime(window.closesAt));
  return isInside ? 'ok' : 'outside-hours';
}
