// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { BusinessHours, BusinessWeekday } from '@adatechnology/meta-whatsapp-contracts';

import type { BusinessHoursEntry } from '@/infra/database/schema';
import { WEEKDAY_NAMES } from '@/shared/time/dates';

// Tenant hours in the shape the WhatsApp module uses for handoff in/out of hours.
export function toModuleBusinessHours(params: { readonly timezone: string; readonly entries: readonly BusinessHoursEntry[] }): BusinessHours {
  return {
    timeZone: params.timezone,
    windows: params.entries.map((entry) => ({ weekday: entry.weekday as BusinessWeekday, start: entry.opensAt, end: entry.closesAt })),
  };
}

function formatHour(time: string): string {
  const [hours, minutes] = time.split(':');
  return minutes === '00' ? `${Number(hours)}h` : `${Number(hours)}h${minutes}`;
}

function describeWeekdays(weekdays: readonly number[]): string {
  const names = weekdays.map((weekday) => WEEKDAY_NAMES[weekday] ?? '');
  const isConsecutive = weekdays.every((weekday, index) => index === 0 || weekday === (weekdays[index - 1] ?? -2) + 1);
  if (weekdays.length >= 3 && isConsecutive) return `de ${names[0]} a ${names[names.length - 1]}`;
  if (names.length === 1) return `${names[0]}`;
  return `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}`;
}

export function describeBusinessHours(entries: readonly BusinessHoursEntry[]): string {
  if (entries.length === 0) return 'em horário a combinar';
  const groups = new Map<string, number[]>();
  for (const entry of [...entries].sort((left, right) => left.weekday - right.weekday)) {
    const key = `${entry.opensAt}-${entry.closesAt}`;
    groups.set(key, [...(groups.get(key) ?? []), entry.weekday]);
  }
  const parts = [...groups.entries()].map(([key, weekdays]) => {
    const [opensAt = '', closesAt = ''] = key.split('-');
    return `${describeWeekdays(weekdays)}, das ${formatHour(opensAt)} às ${formatHour(closesAt)}`;
  });
  return parts.join('; ');
}
