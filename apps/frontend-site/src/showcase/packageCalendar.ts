// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { resolveStayPeriod, resolveStayRules } from '../../../api/src/shared/booking/stayRules';
import { EMPTY_STAY_CALENDAR, type StayCalendar } from '../../../api/src/shared/booking/stayRules.types';
import { crossesBlockedDays, type BlockedDays } from './bookedNights';
import type { Offer } from './offer.types';
import { describeCalendarDay, isClosedDay, seasonNoticesFor, stayTargetOfOffer } from './stayCalendar';
import { t } from '../i18n/messages';
import { weekdayNames } from '../i18n/formatters';
import { formatDayMonth, parseIso, toIso } from './stayDates';

// What the calendar needs from the package rules and the company calendar: which days can be a start, the end a fixed
// length implies (a season's Sunday end included), which ends a free length accepts, and what to say about a day.
export type StartRule = {
  readonly isAllowed: (date: Date) => boolean;
  // Undefined = the guest picks the end for that start.
  readonly endFor: (start: Date) => Date | undefined;
  readonly isEndAllowed: (start: Date, end: Date) => boolean;
  // Why a typed start (or, with `end`, a typed period) is refused, in the guest's language; undefined = accepted.
  readonly refusalOf: (start: Date, end?: Date) => string | undefined;
  // Why this start has a fixed end ("Temporada de verão: a saída é sempre domingo, 17 jan"); undefined when the guest picks the end.
  readonly fixedEndNote: (start: Date) => string | undefined;
  // True when no start can choose its own end (the quick picks are hidden then).
  readonly isAlwaysFixed: boolean;
  readonly isClosed: (date: Date) => boolean;
  readonly describeDay: (date: Date) => string | undefined;
  readonly noticesFor: (from: Date, to: Date) => string[];
  readonly summary: string;
};

function hasCalendarRules(calendar: StayCalendar): boolean {
  return calendar.seasons.length + calendar.daysOff.length + calendar.blockedDates.length > 0;
}

function hasPackageRules(offer: Offer): boolean {
  const booking = offer.details?.booking;
  return booking !== undefined && (booking.startWeekdays.length > 0 || booking.nights !== null || booking.eventDays !== null);
}

// Undefined when neither the package nor the company calendar has a rule (the calendar behaves as before). A start whose
// whole period would cross a held day is not offered either: the fixed length is not the guest's to change.
export function buildStartRule(params: { readonly offer: Offer | undefined; readonly blocked: BlockedDays; readonly calendar?: StayCalendar }): StartRule | undefined {
  const { offer, blocked } = params;
  const calendar = params.calendar ?? EMPTY_STAY_CALENDAR;
  const target = stayTargetOfOffer(offer);
  if (offer === undefined || target === undefined || (!hasPackageRules(offer) && !hasCalendarRules(calendar))) return undefined;
  const isInclusive = target.kind === 'event' || offer.holdsCheckoutDay === true;
  const periodOf = (start: Date, end: Date | undefined) => resolveStayPeriod({ target, calendar, checkIn: toIso(start), checkOut: end === undefined ? null : toIso(end), translate: t });
  const isFixedAt = (start: Date): boolean => {
    const rules = resolveStayRules({ target, date: toIso(start), calendar, translate: t }).rules;
    return target.kind === 'lodging' ? rules.nights !== null : rules.eventDays !== null;
  };
  const endFor = (start: Date): Date | undefined => {
    if (!isFixedAt(start)) return undefined;
    const end = periodOf(start, undefined).checkOut;
    return end === null ? undefined : parseIso(end);
  };
  const isPackageFixed = target.kind === 'lodging' ? target.details.booking.nights !== null : target.details.booking.eventDays !== null;
  return {
    isAllowed: (date) => {
      if (resolveStayRules({ target, date: toIso(date), calendar, translate: t }).refusal !== undefined) return false;
      if (!isFixedAt(date)) return true;
      const end = endFor(date);
      return periodOf(date, end).violation === undefined && !crossesBlockedDays({ checkIn: date, checkOut: end, blocked, isInclusive });
    },
    endFor,
    isEndAllowed: (start, end) => periodOf(start, end).violation === undefined,
    fixedEndNote: (start) => {
      const end = endFor(start);
      if (end === undefined) return undefined;
      const resolution = resolveStayRules({ target, date: toIso(start), calendar, translate: t });
      const source = resolution.season?.name ?? resolution.special?.label ?? offer.title;
      return t('booking.dates.fixedEnd', { source, weekday: weekdayNames('long')[end.getDay()] ?? '', date: formatDayMonth(end) });
    },
    refusalOf: (start, end) => {
      const refusal = resolveStayRules({ target, date: toIso(start), calendar, translate: t }).refusal;
      if (refusal !== undefined) return refusal;
      const fixedEnd = endFor(start);
      return periodOf(start, end ?? fixedEnd).violation;
    },
    isAlwaysFixed: isPackageFixed && calendar.seasons.every((season) => season.endWeekday !== null || season.nights !== null),
    isClosed: (date) => isClosedDay({ target, calendar, date }),
    // The season name alone read as "blocked by the season" on every day; a refused start day now says why.
    describeDay: (date) => {
      const base = describeCalendarDay({ target, calendar, date });
      const isPast = toIso(date) < toIso(new Date());
      if (isPast || isClosedDay({ target, calendar, date })) return base;
      const refusal = resolveStayRules({ target, date: toIso(date), calendar, translate: t }).refusal;
      return refusal === undefined ? base : refusal;
    },
    noticesFor: (from, to) => seasonNoticesFor({ target, calendar, from, to }),
    summary: target.details.booking.startWeekdays.length > 0 || hasCalendarRules(calendar) ? t('stay.calendar.startDaysOnly') : '',
  };
}

// The end a fixed-length start implies when it differs from the current one; undefined leaves the end as the guest picked it.
export function fixedEndCorrection(params: { readonly startRule: StartRule | undefined; readonly checkIn: Date; readonly checkOut: Date | undefined }): string | undefined {
  const fixedEnd = params.startRule?.endFor(params.checkIn);
  if (fixedEnd === undefined) return undefined;
  const current = toIso(params.checkOut ?? params.checkIn);
  return toIso(fixedEnd) === current ? undefined : toIso(fixedEnd);
}


const AUTO_PICK_HORIZON_DAYS = 400;
const AUTO_PICK_NIGHTS = [2, 3, 1, 4, 5, 6, 7] as const;

// The first period the package sells, counted from tomorrow: an allowed start, the end its fixed length implies (or the
// shortest free length the company calendar accepts) and no held day in between. Undefined without rules to follow or when
// nothing fits within the horizon.
export function firstAvailableStay(params: { readonly startRule: StartRule | undefined; readonly from: Date; readonly blocked: BlockedDays; readonly isInclusive: boolean; readonly isSingleDate: boolean }): { readonly checkIn: Date; readonly checkOut: Date | undefined } | undefined {
  const { startRule, blocked, isInclusive } = params;
  if (startRule === undefined) return undefined;
  for (let offset = 0; offset < AUTO_PICK_HORIZON_DAYS; offset += 1) {
    const start = new Date(params.from.getFullYear(), params.from.getMonth(), params.from.getDate() + offset);
    if (!startRule.isAllowed(start)) continue;
    if (params.isSingleDate) {
      if (!crossesBlockedDays({ checkIn: start, checkOut: undefined, blocked, isInclusive })) return { checkIn: start, checkOut: undefined };
      continue;
    }
    const fixedEnd = startRule.endFor(start);
    if (fixedEnd !== undefined) return { checkIn: start, checkOut: fixedEnd };
    for (const nights of AUTO_PICK_NIGHTS) {
      const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + nights);
      if (startRule.isEndAllowed(start, end) && !crossesBlockedDays({ checkIn: start, checkOut: end, blocked, isInclusive })) return { checkIn: start, checkOut: end };
    }
  }
  return undefined;
}

const PACKAGE_DAY_LOOKBACK = 14;

// Days between `from` and `to` that some valid arrival covers: the nights after an entry day up to its fixed end (the
// departure included), or any of the next two weeks when the guest picks the length. The calendar shows them as part of
// the package instead of greyed out, so "only Wednesday to Friday" stops reading as "only those days are available".
export function packageDaysIn(params: { readonly startRule: StartRule; readonly from: Date; readonly to: Date; readonly isStartOk: (date: Date) => boolean }): ReadonlySet<string> {
  const { startRule, from, to, isStartOk } = params;
  const days = new Set<string>();
  for (let start = addDaysLocal(from, -PACKAGE_DAY_LOOKBACK); start <= to; start = addDaysLocal(start, 1)) {
    if (!isStartOk(start)) continue;
    const end = startRule.endFor(start) ?? addDaysLocal(start, PACKAGE_DAY_LOOKBACK);
    for (let day = addDaysLocal(start, 1); day <= end; day = addDaysLocal(day, 1)) {
      if (day >= from && day <= to) days.add(toIso(day));
    }
  }
  return days;
}

function addDaysLocal(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}
