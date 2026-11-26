// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { BusinessException, BusinessHoursEntry } from '@/infra/database/schema';
import { isOpenAt, resolveBusinessDay, type BusinessInterval } from '@/modules/tenants/shared/businessSchedule';
import { WEEKDAY_NAMES, addDaysToIso, readLocalClock } from '@/shared/time/dates';

// Monday first: the order a pt-BR schedule is read in.
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;
const SHORT_WEEKDAY: Readonly<Record<number, string>> = { 0: 'Dom', 1: 'Seg', 2: 'Ter', 3: 'Qua', 4: 'Qui', 5: 'Sex', 6: 'Sáb' };
const RANGE_MINIMUM_DAYS = 3;
const UPCOMING_EXCEPTION_DAYS = 14;
const NEXT_OPENING_SEARCH_DAYS = 14;
const MAXIMUM_LISTED_EXCEPTIONS = 2;
const CLOSED_LABEL = 'fechado';
const SEPARATOR = ' · ';

export type BusinessScheduleInput = {
  readonly timezone: string;
  readonly entries: readonly BusinessHoursEntry[];
  readonly exceptions: readonly BusinessException[];
  readonly now: Date;
};

function formatHour(time: string): string {
  const [hours = '0', minutes = '00'] = time.split(':');
  return minutes === '00' ? `${Number(hours)}h` : `${Number(hours)}h${minutes}`;
}

function describeIntervals(intervals: readonly BusinessInterval[]): string {
  if (intervals.length === 0) return CLOSED_LABEL;
  return intervals.map((interval) => `${formatHour(interval.opensAt)}–${formatHour(interval.closesAt)}`).join(' e ');
}

function describeWeekdayGroup(weekdays: readonly number[]): string {
  const names = weekdays.map((weekday, index) => index === 0 ? SHORT_WEEKDAY[weekday] ?? '' : (SHORT_WEEKDAY[weekday] ?? '').toLowerCase());
  const positions = weekdays.map((weekday) => WEEK_ORDER.indexOf(weekday as (typeof WEEK_ORDER)[number]));
  const isConsecutive = positions.every((position, index) => index === 0 || position === (positions[index - 1] ?? -2) + 1);
  if (names.length >= RANGE_MINIMUM_DAYS && isConsecutive) return `${names[0]} a ${names[names.length - 1]}`;
  if (names.length <= 2) return names.join(' e ');
  return `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}`;
}

function describeUpcomingExceptions(params: BusinessScheduleInput): string[] {
  const today = readLocalClock({ now: params.now, timezone: params.timezone }).date;
  const limit = addDaysToIso({ isoDate: today, days: UPCOMING_EXCEPTION_DAYS });
  return params.exceptions
    .filter((exception) => exception.date >= today && exception.date <= limit)
    .slice(0, MAXIMUM_LISTED_EXCEPTIONS)
    .map((exception) => {
      const [, month, day] = exception.date.split('-');
      const label = exception.label ? ` (${exception.label})` : '';
      return `${day}/${month}${label}: ${describeIntervals(exception.kind === 'closed' ? [] : exception.intervals)}`;
    });
}

// "Seg a sex: 8h–12h e 14h–18h · Sáb: 8h–18h · Dom: fechado", plus the next dates with special hours.
export function describeCompactBusinessHours(params: BusinessScheduleInput): string {
  if (params.entries.length === 0) return 'horário a combinar';
  const groups = new Map<string, number[]>();
  for (const weekday of WEEK_ORDER) {
    const intervals = params.entries.filter((entry) => entry.weekday === weekday).sort((left, right) => left.opensAt.localeCompare(right.opensAt));
    const key = describeIntervals(intervals);
    groups.set(key, [...(groups.get(key) ?? []), weekday]);
  }
  const weekly = [...groups.entries()].sort(([leftKey, left], [rightKey, right]) => {
    if (leftKey === CLOSED_LABEL) return 1;
    if (rightKey === CLOSED_LABEL) return -1;
    return WEEK_ORDER.indexOf(left[0] as (typeof WEEK_ORDER)[number]) - WEEK_ORDER.indexOf(right[0] as (typeof WEEK_ORDER)[number]);
  }).map(([key, weekdays]) => `${describeWeekdayGroup(weekdays)}: ${key}`);
  return [...weekly, ...describeUpcomingExceptions(params)].join(SEPARATOR);
}

function describeOpeningMoment(params: { readonly dayOffset: number; readonly weekday: number; readonly opensAt: string }): string {
  const hour = formatHour(params.opensAt);
  if (params.dayOffset === 0) return `hoje às ${hour}`;
  if (params.dayOffset === 1) return `amanhã às ${hour}`;
  return `${WEEKDAY_NAMES[params.weekday]} às ${hour}`;
}

function findNextOpening(params: BusinessScheduleInput): string | undefined {
  const clock = readLocalClock({ now: params.now, timezone: params.timezone });
  for (let dayOffset = 0; dayOffset <= NEXT_OPENING_SEARCH_DAYS; dayOffset += 1) {
    const date = addDaysToIso({ isoDate: clock.date, days: dayOffset });
    const day = resolveBusinessDay({ entries: params.entries, exceptions: params.exceptions, date });
    const next = day.intervals.find((interval) => dayOffset > 0 || toMinutes(interval.opensAt) > clock.minutesOfDay);
    if (next) return describeOpeningMoment({ dayOffset, weekday: day.weekday, opensAt: next.opensAt });
  }
  return undefined;
}

function toMinutes(time: string): number {
  const [hours = '0', minutes = '0'] = time.split(':');
  return Number(hours) * 60 + Number(minutes);
}

// What the customer needs to know right now: the team is here, or when it is back. Empty when no hours are configured.
export function describeScheduleStatus(params: BusinessScheduleInput): string {
  if (params.entries.length === 0) return '';
  if (isOpenAt(params)) return 'Estamos atendendo agora 🟢';
  const nextOpening = findNextOpening(params);
  return nextOpening ? `Agora estamos fora do horário; a equipe volta ${nextOpening} 🌙` : 'Agora estamos fora do horário 🌙';
}

// The two variables every robot text may use: `{{horarioAtendimento}}` and `{{statusAgora}}`.
export function buildScheduleVariables(params: BusinessScheduleInput): { readonly horarioAtendimento: string; readonly statusAgora: string } {
  return { horarioAtendimento: describeCompactBusinessHours(params), statusAgora: describeScheduleStatus(params) };
}
