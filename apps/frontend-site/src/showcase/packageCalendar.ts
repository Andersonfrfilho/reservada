// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { resolveStayPeriod, resolveStayRules } from '../../../api/src/shared/booking/stayRules';
import { EMPTY_STAY_CALENDAR, type StayCalendar } from '../../../api/src/shared/booking/stayRules.types';
import { crossesBlockedDays, type BlockedDays } from './bookedNights';
import type { Offer } from './offer.types';
import { describeCalendarDay, isClosedDay, seasonNoticesFor, stayTargetOfOffer } from './stayCalendar';
import { t } from '../i18n/messages';
import { parseIso, toIso } from './stayDates';

// What the calendar needs from the package rules and the company calendar: which days can be a start, the end a fixed
// length implies (a season's Sunday end included), which ends a free length accepts, and what to say about a day.
export type StartRule = {
  readonly isAllowed: (date: Date) => boolean;
  // Undefined = the guest picks the end for that start.
  readonly endFor: (start: Date) => Date | undefined;
  readonly isEndAllowed: (start: Date, end: Date) => boolean;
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
    isAlwaysFixed: isPackageFixed && calendar.seasons.every((season) => season.endWeekday !== null || season.nights !== null),
    isClosed: (date) => isClosedDay({ target, calendar, date }),
    describeDay: (date) => describeCalendarDay({ target, calendar, date }),
    noticesFor: (from, to) => seasonNoticesFor({ target, calendar, from, to }),
    summary: target.details.booking.startWeekdays.length > 0 || hasCalendarRules(calendar) ? t('stay.calendar.startDaysOnly') : '',
  };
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
