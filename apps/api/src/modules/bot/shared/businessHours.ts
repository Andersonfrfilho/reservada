// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { BusinessHours, BusinessWeekday } from '@adatechnology/meta-whatsapp-contracts';

import type { BusinessException, BusinessHoursEntry } from '@/infra/database/schema';
import { intervalsOfWeekday } from '@/modules/tenants/shared/businessSchedule';
import { WEEKDAY_NAMES, readLocalClock, weekdayOf } from '@/shared/time/dates';

// Tenant hours in the shape the WhatsApp module uses for handoff in/out of hours. The module reads weekly windows (a weekday may
// repeat) and closed dates; special hours of a date are resolved here because the module is asked at the moment of the check.
export function toModuleBusinessHours(params: {
  readonly timezone: string;
  readonly entries: readonly BusinessHoursEntry[];
  readonly exceptions: readonly BusinessException[];
  readonly now: Date;
}): BusinessHours {
  const today = readLocalClock({ now: params.now, timezone: params.timezone }).date;
  const special = params.exceptions.find((exception) => exception.date === today && exception.kind === 'special');
  const specialWeekday = special ? weekdayOf(today) : undefined;
  const weeklyEntries = params.entries.filter((entry) => entry.weekday !== specialWeekday);
  const specialEntries = special ? special.intervals.map((interval) => ({ weekday: weekdayOf(today), ...interval })) : [];
  return {
    timeZone: params.timezone,
    windows: [...weeklyEntries, ...specialEntries].map((entry) => ({ weekday: entry.weekday as BusinessWeekday, start: entry.opensAt, end: entry.closesAt })),
    closedDates: params.exceptions.filter((exception) => exception.kind === 'closed').map((exception) => exception.date),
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
  for (let weekday = 0; weekday <= 6; weekday += 1) {
    const intervals = intervalsOfWeekday({ entries, weekday });
    if (intervals.length === 0) continue;
    const key = intervals.map((interval) => `${interval.opensAt}-${interval.closesAt}`).join(' ');
    groups.set(key, [...(groups.get(key) ?? []), weekday]);
  }
  const parts = [...groups.entries()].map(([key, weekdays]) => {
    const spans = key.split(' ').map((span) => {
      const [opensAt = '', closesAt = ''] = span.split('-');
      return `das ${formatHour(opensAt)} às ${formatHour(closesAt)}`;
    });
    return `${describeWeekdays(weekdays)}, ${spans.join(' e ')}`;
  });
  return parts.join('; ');
}
