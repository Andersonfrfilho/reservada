// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// The company calendar (seasons, staff days off, blocked dates) read by the site through the API's own resolver.
import { describeDateRange, findBlockedDates, findSeason, resolveStayRules, type StayTarget } from '../../../api/src/shared/booking/stayRules';
import { BLOCKED_DATE_MODE, DAY_OFF_BLOCK, type StayCalendar, type StayResolution } from '../../../api/src/shared/booking/stayRules.types';
import type { Offer } from './offer.types';
import { t } from '../i18n/messages';
import { toIso } from './stayDates';

const WEEKDAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;

export function stayTargetOfOffer(offer: Offer | undefined): StayTarget | undefined {
  if (offer === undefined || offer.details === undefined || offer.packageCategory === undefined) return undefined;
  return { packageId: offer.id, packageName: offer.title, kind: offer.packageCategory, details: offer.details };
}

export function resolveOfferStay(params: { readonly offer: Offer | undefined; readonly calendar: StayCalendar; readonly date: Date }): StayResolution | undefined {
  const target = stayTargetOfOffer(params.offer);
  return target === undefined ? undefined : resolveStayRules({ target, date: toIso(params.date), calendar: params.calendar, translate: t });
}

// Struck-through days: a closed date of this package (no arrival, no stay through it).
export function isClosedDay(params: { readonly target: StayTarget; readonly calendar: StayCalendar; readonly date: Date }): boolean {
  return findBlockedDates({ calendar: params.calendar, target: params.target, date: toIso(params.date) }).some((entry) => entry.mode === BLOCKED_DATE_MODE.CLOSED);
}

// The tooltip of a day: why it is closed, the staff day off, or the season it belongs to.
export function describeCalendarDay(params: { readonly target: StayTarget; readonly calendar: StayCalendar; readonly date: Date }): string | undefined {
  const isoDate = toIso(params.date);
  const blocked = findBlockedDates({ calendar: params.calendar, target: params.target, date: isoDate });
  const closed = blocked.find((entry) => entry.mode === BLOCKED_DATE_MODE.CLOSED);
  if (closed) return t('stay.rules.closedOn', { label: closed.label, range: describeDateRange({ ...closed, translate: t }) });
  const weekday = params.date.getDay();
  const dayOff = params.calendar.daysOff.find((entry) => entry.weekdays.includes(weekday));
  const dayOffKey = dayOff === undefined ? undefined : dayOff.blocks === DAY_OFF_BLOCK.BOTH ? 'noArrivalsOrDepartures' : dayOff.blocks === DAY_OFF_BLOCK.ARRIVAL ? 'noArrivals' : 'noDepartures';
  const dayOffText = dayOffKey === undefined ? '' : t(`stay.calendar.${dayOffKey}`, { weekday: t(`stay.calendar.weekdayPlural.${WEEKDAY_KEYS[weekday] ?? 'sun'}`) });
  const special = blocked.find((entry) => entry.mode === BLOCKED_DATE_MODE.SPECIAL);
  const season = findSeason({ calendar: params.calendar, target: params.target, date: isoDate });
  const parts = [dayOffText, special?.label ?? '', season?.name ?? ''].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : undefined;
}

// Notices of the seasons of this package that touch the months on screen (shown once each, under the calendar).
export function seasonNoticesFor(params: { readonly target: StayTarget; readonly calendar: StayCalendar; readonly from: Date; readonly to: Date }): string[] {
  const from = toIso(params.from);
  const to = toIso(params.to);
  return params.calendar.seasons
    .filter((season) => season.isActive && season.notice !== '' && season.startsOn <= to && season.endsOn >= from
      && (season.packageIds.length > 0 ? season.packageIds.includes(params.target.packageId) : params.target.kind === 'lodging'))
    .map((season) => season.notice);
}
