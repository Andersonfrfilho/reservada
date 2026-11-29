// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { BusinessException, BusinessHoursEntry } from '@/infra/database/schema';
import { isOpenAt, resolveBusinessDay, type BusinessInterval } from '@/modules/tenants/shared/businessSchedule';
import { weekdayName } from '@/shared/i18n/botWords';
import { DEFAULT_SITE_LOCALE, type SiteLocale } from '@/shared/i18n/siteLocales';
import { addDaysToIso, readLocalClock } from '@/shared/time/dates';

// Monday first: the order a pt-BR schedule is read in.
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;
const RANGE_MINIMUM_DAYS = 3;
const UPCOMING_EXCEPTION_DAYS = 14;
const NEXT_OPENING_SEARCH_DAYS = 14;
const MAXIMUM_LISTED_EXCEPTIONS = 2;
const SEPARATOR = ' · ';

type ScheduleWords = {
  readonly closed: string;
  readonly and: string;
  readonly through: string;
  readonly noHours: string;
  readonly openNow: string;
  readonly outOfHours: string;
  readonly backAt: (moment: string) => string;
  readonly returning: (params: { readonly moment: string; readonly closedToday: string | undefined }) => string;
  readonly today: string;
  readonly tomorrow: string;
  readonly at: string;
  readonly shortWeekdays: Readonly<Record<number, string>>;
  readonly hour: (time: string) => string;
  readonly lowercasesFollowing: boolean;
};

const SCHEDULE_WORDS: Readonly<Record<SiteLocale, ScheduleWords>> = {
  'pt-BR': {
    closed: 'fechado', and: ' e ', through: ' a ', noHours: 'horário a combinar', openNow: 'Estamos atendendo agora 🟢', outOfHours: 'Agora estamos fora do horário 🌙',
    backAt: (moment) => `Agora estamos fora do horário; a equipe volta ${moment} 🌙`,
    returning: ({ moment, closedToday }) => (closedToday ? `Como hoje é ${closedToday}, retornamos ${moment}.` : `Retornamos ${moment}.`), today: 'hoje', tomorrow: 'amanhã', at: 'às', lowercasesFollowing: true,
    shortWeekdays: { 0: 'Dom', 1: 'Seg', 2: 'Ter', 3: 'Qua', 4: 'Qui', 5: 'Sex', 6: 'Sáb' },
    hour: (time) => { const [hours = '0', minutes = '00'] = time.split(':'); return minutes === '00' ? `${Number(hours)}h` : `${Number(hours)}h${minutes}`; },
  },
  en: {
    closed: 'closed', and: ' and ', through: ' to ', noHours: 'hours to be arranged', openNow: 'We are available now 🟢', outOfHours: 'We are outside our hours right now 🌙',
    backAt: (moment) => `We are outside our hours right now; the team is back ${moment} 🌙`,
    returning: ({ moment }) => `We are back ${moment}.`, today: 'today', tomorrow: 'tomorrow', at: 'at', lowercasesFollowing: false,
    shortWeekdays: { 0: 'Sun', 1: 'Mon', 2: 'Tue', 3: 'Wed', 4: 'Thu', 5: 'Fri', 6: 'Sat' }, hour: (time) => time,
  },
  es: {
    closed: 'cerrado', and: ' y ', through: ' a ', noHours: 'horario a convenir', openNow: 'Estamos atendiendo ahora 🟢', outOfHours: 'Ahora estamos fuera de horario 🌙',
    backAt: (moment) => `Ahora estamos fuera de horario; el equipo vuelve ${moment} 🌙`,
    returning: ({ moment }) => `Volvemos ${moment}.`, today: 'hoy', tomorrow: 'mañana', at: 'a las', lowercasesFollowing: true,
    shortWeekdays: { 0: 'Dom', 1: 'Lun', 2: 'Mar', 3: 'Mié', 4: 'Jue', 5: 'Vie', 6: 'Sáb' }, hour: (time) => time,
  },
  'zh-CN': {
    closed: '休息', and: '、', through: '至', noHours: '服务时间另行约定', openNow: '我们正在服务中 🟢', outOfHours: '目前不在服务时间内 🌙',
    backAt: (moment) => `目前不在服务时间内，团队将于${moment}恢复服务 🌙`,
    returning: ({ moment }) => `团队将于${moment}恢复服务。`, today: '今天', tomorrow: '明天', at: '', lowercasesFollowing: false,
    shortWeekdays: { 0: '周日', 1: '周一', 2: '周二', 3: '周三', 4: '周四', 5: '周五', 6: '周六' }, hour: (time) => time,
  },
};

function wordsOf(locale: SiteLocale | undefined): ScheduleWords {
  return SCHEDULE_WORDS[locale ?? DEFAULT_SITE_LOCALE];
}

export type BusinessScheduleInput = {
  readonly locale?: SiteLocale;
  readonly timezone: string;
  readonly entries: readonly BusinessHoursEntry[];
  readonly exceptions: readonly BusinessException[];
  readonly now: Date;
};

function describeIntervals(params: { readonly intervals: readonly BusinessInterval[]; readonly words: ScheduleWords }): string {
  const { words } = params;
  if (params.intervals.length === 0) return words.closed;
  return params.intervals.map((interval) => `${words.hour(interval.opensAt)}–${words.hour(interval.closesAt)}`).join(words.and);
}

function describeWeekdayGroup(params: { readonly weekdays: readonly number[]; readonly words: ScheduleWords }): string {
  const { weekdays, words } = params;
  const names = weekdays.map((weekday, index) => {
    const name = words.shortWeekdays[weekday] ?? '';
    return index === 0 || !words.lowercasesFollowing ? name : name.toLowerCase();
  });
  const positions = weekdays.map((weekday) => WEEK_ORDER.indexOf(weekday as (typeof WEEK_ORDER)[number]));
  const isConsecutive = positions.every((position, index) => index === 0 || position === (positions[index - 1] ?? -2) + 1);
  if (names.length >= RANGE_MINIMUM_DAYS && isConsecutive) return `${names[0]}${words.through}${names[names.length - 1]}`;
  if (names.length <= 2) return names.join(words.and);
  return `${names.slice(0, -1).join(', ')}${words.and}${names[names.length - 1]}`;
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
      return `${day}/${month}${label}: ${describeIntervals({ intervals: exception.kind === 'closed' ? [] : exception.intervals, words: wordsOf(params.locale) })}`;
    });
}

// "Seg a sex: 8h–12h e 14h–18h · Sáb: 8h–18h · Dom: fechado", plus the next dates with special hours.
export function describeCompactBusinessHours(params: BusinessScheduleInput): string {
  const words = wordsOf(params.locale);
  if (params.entries.length === 0) return words.noHours;
  const groups = new Map<string, number[]>();
  for (const weekday of WEEK_ORDER) {
    const intervals = params.entries.filter((entry) => entry.weekday === weekday).sort((left, right) => left.opensAt.localeCompare(right.opensAt));
    const key = describeIntervals({ intervals, words });
    groups.set(key, [...(groups.get(key) ?? []), weekday]);
  }
  const weekly = [...groups.entries()].sort(([leftKey, left], [rightKey, right]) => {
    if (leftKey === words.closed) return 1;
    if (rightKey === words.closed) return -1;
    return WEEK_ORDER.indexOf(left[0] as (typeof WEEK_ORDER)[number]) - WEEK_ORDER.indexOf(right[0] as (typeof WEEK_ORDER)[number]);
  }).map(([key, weekdays]) => `${describeWeekdayGroup({ weekdays, words })}: ${key}`);
  return [...weekly, ...describeUpcomingExceptions(params)].join(SEPARATOR);
}

function describeOpeningMoment(params: { readonly dayOffset: number; readonly isoDate: string; readonly opensAt: string; readonly locale: SiteLocale | undefined }): string {
  const words = wordsOf(params.locale);
  const hour = words.hour(params.opensAt);
  const day = params.dayOffset === 0 ? words.today : params.dayOffset === 1 ? words.tomorrow : weekdayName({ isoDate: params.isoDate, locale: params.locale ?? DEFAULT_SITE_LOCALE, style: 'long' }).replace(/-feira$/, '').toLowerCase();
  return [day, words.at, hour].filter((part) => part !== '').join(words.at === '' ? '' : ' ');
}

function findNextOpening(params: BusinessScheduleInput): string | undefined {
  const clock = readLocalClock({ now: params.now, timezone: params.timezone });
  for (let dayOffset = 0; dayOffset <= NEXT_OPENING_SEARCH_DAYS; dayOffset += 1) {
    const date = addDaysToIso({ isoDate: clock.date, days: dayOffset });
    const day = resolveBusinessDay({ entries: params.entries, exceptions: params.exceptions, date });
    const next = day.intervals.find((interval) => dayOffset > 0 || toMinutes(interval.opensAt) > clock.minutesOfDay);
    if (next) return describeOpeningMoment({ dayOffset, isoDate: date, opensAt: next.opensAt, locale: params.locale });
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
  const words = wordsOf(params.locale);
  if (isOpenAt(params)) return words.openNow;
  const nextOpening = findNextOpening(params);
  return nextOpening ? words.backAt(nextOpening) : words.outOfHours;
}

// "de segunda a sábado, das 8h às 18h" when every open day shares one interval (Portuguese); any other schedule reads as the compact summary.
function describeHoursSentence(params: BusinessScheduleInput): string {
  const compact = describeCompactBusinessHours(params);
  if (params.locale !== undefined && params.locale !== DEFAULT_SITE_LOCALE) return compact;
  const words = wordsOf(params.locale);
  const openDays = WEEK_ORDER.filter((weekday) => params.entries.some((entry) => entry.weekday === weekday));
  const keys = new Set(openDays.map((weekday) => params.entries.filter((entry) => entry.weekday === weekday).map((entry) => `${entry.opensAt}-${entry.closesAt}`).sort().join('|')));
  const [only] = [...keys];
  const intervals = openDays[0] === undefined ? [] : params.entries.filter((entry) => entry.weekday === openDays[0]);
  if (keys.size !== 1 || only === undefined || intervals.length !== 1 || !intervals[0]) return compact;
  const names = openDays.map((weekday) => ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'][weekday] ?? '');
  const positions = openDays.map((weekday) => WEEK_ORDER.indexOf(weekday));
  const isConsecutive = positions.every((position, index) => index === 0 || position === (positions[index - 1] ?? -2) + 1);
  const days = names.length >= 2 && isConsecutive ? `de ${names[0]} a ${names[names.length - 1]}` : names.length === 1 ? `${names[0]}` : `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}`;
  return `${days}, das ${words.hour(intervals[0].opensAt)} às ${words.hour(intervals[0].closesAt)}`;
}

// "Retornamos amanhã às 8h." (with "Como hoje é domingo, " when the team does not work today at all); empty when it is open now or no hours are set.
function describeReturn(params: BusinessScheduleInput): string {
  if (params.entries.length === 0 || isOpenAt(params)) return '';
  const nextOpening = findNextOpening(params);
  if (!nextOpening) return '';
  const today = readLocalClock({ now: params.now, timezone: params.timezone }).date;
  const isClosedToday = resolveBusinessDay({ entries: params.entries, exceptions: params.exceptions, date: today }).isClosed;
  const closedToday = isClosedToday ? weekdayName({ isoDate: today, locale: params.locale ?? DEFAULT_SITE_LOCALE, style: 'long' }).replace(/-feira$/, '').toLowerCase() : undefined;
  return wordsOf(params.locale).returning({ moment: nextOpening, closedToday });
}

// The variables every robot text may use: `{{horarioAtendimento}}`, `{{statusAgora}}`, `{{horarioFrase}}` and `{{retornoEquipe}}`.
export function buildScheduleVariables(params: BusinessScheduleInput): { readonly horarioAtendimento: string; readonly statusAgora: string; readonly horarioFrase: string; readonly retornoEquipe: string } {
  return {
    horarioAtendimento: describeCompactBusinessHours(params), statusAgora: describeScheduleStatus(params),
    horarioFrase: params.entries.length === 0 ? wordsOf(params.locale).noHours : describeHoursSentence(params), retornoEquipe: describeReturn(params),
  };
}
