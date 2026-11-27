// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { BusinessException, BusinessHoursEntry } from '@/infra/database/schema';
import { resolveBusinessDay } from '@/modules/tenants/shared/businessSchedule';
import type { Tenant } from '@/modules/tenants/tenants.service';
import { ValidationError } from '@/shared/errors/AppError';
import { minutesFromTime, readLocalClock } from '@/shared/time/dates';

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

// A table slot a guest can still take: today or later, a time that has not passed, inside the restaurant hours.
export function assertTableSlot(params: { readonly tenant: Tenant; readonly date: string; readonly time: string }): void {
  const { tenant, date, time } = params;
  const clock = readLocalClock({ now: new Date(), timezone: tenant.timezone });
  if (date < clock.date) throw new ValidationError('Escolha uma data de hoje em diante', { field: 'date' });
  if (date === clock.date && minutesFromTime(time) <= clock.minutesOfDay) throw new ValidationError('Escolha um horário que ainda não passou', { field: 'time' });
  const slot = checkTableSlot({ businessHours: tenant.businessHours, exceptions: tenant.businessExceptions, date, time });
  if (slot === 'closed-day') throw new ValidationError('O restaurante não abre nesse dia', { field: 'date' });
  if (slot === 'outside-hours') throw new ValidationError('Escolha um horário dentro do funcionamento', { field: 'time' });
}
