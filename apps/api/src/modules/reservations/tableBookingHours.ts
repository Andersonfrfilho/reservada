// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { BusinessException, BusinessHoursEntry, TableSlotPeriod } from '@/infra/database/schema';
import { resolveBusinessDay } from '@/modules/tenants/shared/businessSchedule';
import type { Tenant } from '@/modules/tenants/tenants.service';
import { ValidationError } from '@/shared/errors/AppError';
import { minutesFromTime, readLocalClock, weekdayOf } from '@/shared/time/dates';

// Public table booking (site and robot) is on unless the company turned it off.
export function isPublicTableBookingEnabled(settings: { readonly tableBooking?: { readonly isPublicEnabled?: boolean | undefined } | undefined }): boolean {
  return settings.tableBooking?.isPublicEnabled !== false;
}

export type OpenWindow = { readonly opensAt: string; readonly closesAt: string };

// The only place table booking reads the tenant hours: weekly intervals plus date exceptions (tenant.businessExceptions).
// No configured hours means the restaurant is not restricted.
export function listOpenWindows(params: { readonly businessHours: readonly BusinessHoursEntry[]; readonly exceptions?: readonly BusinessException[]; readonly date: string }): readonly OpenWindow[] | undefined {
  const hasException = params.exceptions?.some((exception) => exception.date === params.date) ?? false;
  if (params.businessHours.length === 0 && !hasException) return undefined;
  return resolveBusinessDay({ entries: params.businessHours, exceptions: params.exceptions ?? [], date: params.date }).intervals;
}

export type TableSlotCheck = 'ok' | 'closed-day' | 'outside-hours';

function isInsideWindows(windows: readonly OpenWindow[], time: string): boolean {
  const minutes = minutesFromTime(time);
  return windows.some((window) => minutes >= minutesFromTime(window.opensAt) && minutes < minutesFromTime(window.closesAt));
}

// Configured periods of that day: the configured times are the availability, even outside the opening hours, but only on open days. undefined = none configured.
export function listTablePeriods(params: { readonly businessHours: readonly BusinessHoursEntry[]; readonly exceptions?: readonly BusinessException[]; readonly tableSlots?: readonly TableSlotPeriod[] | undefined; readonly date: string }): readonly TableSlotPeriod[] | undefined {
  if (params.tableSlots === undefined || params.tableSlots.length === 0) return undefined;
  const windows = listOpenWindows(params);
  if (windows !== undefined && windows.length === 0) return [];
  const weekday = weekdayOf(params.date);
  return params.tableSlots
    .filter((period) => period.weekdays === undefined || period.weekdays.length === 0 || period.weekdays.includes(weekday))
    .map((period) => ({ label: period.label, times: period.times }))
    .filter((period) => period.times.length > 0);
}

export function checkTableSlot(params: { readonly businessHours: readonly BusinessHoursEntry[]; readonly exceptions?: readonly BusinessException[]; readonly tableSlots?: readonly TableSlotPeriod[] | undefined; readonly date: string; readonly time: string }): TableSlotCheck {
  const windows = listOpenWindows(params);
  if (windows !== undefined && windows.length === 0) return 'closed-day';
  const periods = listTablePeriods(params);
  if (periods !== undefined) return periods.some((period) => period.times.includes(params.time)) ? 'ok' : 'outside-hours';
  if (windows === undefined) return 'ok';
  return isInsideWindows(windows, params.time) ? 'ok' : 'outside-hours';
}

// A table slot a guest can still take: today or later, a time that has not passed, inside the restaurant hours.
export function assertTableSlot(params: { readonly tenant: Tenant; readonly date: string; readonly time: string }): void {
  const { tenant, date, time } = params;
  const clock = readLocalClock({ now: new Date(), timezone: tenant.timezone });
  if (date < clock.date) throw new ValidationError('Escolha uma data de hoje em diante', { field: 'date' });
  if (date === clock.date && minutesFromTime(time) <= clock.minutesOfDay) throw new ValidationError('Escolha um horário que ainda não passou', { field: 'time' });
  const slot = checkTableSlot({ businessHours: tenant.businessHours, exceptions: tenant.businessExceptions, tableSlots: tenant.siteSettings.tableBooking?.slots, date, time });
  if (slot === 'closed-day') throw new ValidationError('O restaurante não abre nesse dia', { field: 'date' });
  if (slot === 'outside-hours') throw new ValidationError('Escolha um horário dentro do funcionamento', { field: 'time' });
}
