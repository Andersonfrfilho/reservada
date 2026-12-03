// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// The one resolver of "what can an arrival on this day be": blocked date (special rule) > season > package rules, then staff
// days off and closed dates. The API enforces it, the bot asks with it and the site draws the calendar with it.
import { translateBookingPortuguese, WEEKDAY_KEYS, type BookingTranslate } from './bookingText';
import { applyFixedLength, describeWeekdays, isStartAllowed, shiftIsoDate, weekdayOfIso, type BookingKind } from './packageBookingRules';
import type { PackageDetails } from './packageDetails.types';
import {
  BLOCKED_DATE_MODE, DAY_OFF_BLOCK, type BlockedDate, type BookingSeason, type StaffDayOff, type StayCalendar, type StayPeriod, type StayResolution, type StayRuleShape,
} from './stayRules.types';

const DAYS_PER_WEEK = 7;

export type StayTarget = { readonly packageId: string; readonly packageName: string; readonly kind: BookingKind; readonly details: PackageDetails };

function isWithin(params: { readonly date: string; readonly startsOn: string; readonly endsOn: string }): boolean {
  return params.date >= params.startsOn && params.date <= params.endsOn;
}

function shortDate(params: { readonly isoDate: string; readonly translate: BookingTranslate }): string {
  return params.translate('stay.rules.shortDate', { day: params.isoDate.slice(8, 10), month: params.isoDate.slice(5, 7) });
}

export function describeDateRange(params: { readonly startsOn: string; readonly endsOn: string; readonly translate?: BookingTranslate }): string {
  const translate = params.translate ?? translateBookingPortuguese;
  const from = shortDate({ isoDate: params.startsOn, translate });
  return params.startsOn === params.endsOn ? from : translate('stay.rules.range', { from, to: shortDate({ isoDate: params.endsOn, translate }) });
}

function closedMessage(params: { readonly closed: BlockedDate; readonly translate: BookingTranslate }): string {
  return params.translate('stay.rules.closedOn', { label: params.closed.label, range: describeDateRange({ ...params.closed, translate: params.translate }) });
}

function weekdayPhrase(params: { readonly group: 'weekdayOn' | 'weekdayAt'; readonly weekday: number; readonly translate: BookingTranslate }): string {
  return params.translate(`stay.rules.${params.group}.${WEEKDAY_KEYS[params.weekday] ?? 'sun'}`);
}

function appliesToPackage(params: { readonly packageIds: readonly string[]; readonly target: StayTarget; readonly isLodgingOnly: boolean }): boolean {
  if (params.packageIds.length > 0) return params.packageIds.includes(params.target.packageId);
  return !params.isLodgingOnly || params.target.kind === 'lodging';
}

export function findSeason(params: { readonly calendar: StayCalendar; readonly target: StayTarget; readonly date: string }): BookingSeason | undefined {
  return params.calendar.seasons.find((season) => season.isActive && isWithin({ date: params.date, ...season })
    && appliesToPackage({ packageIds: season.packageIds, target: params.target, isLodgingOnly: true }));
}

export function findBlockedDates(params: { readonly calendar: StayCalendar; readonly target: StayTarget; readonly date: string }): BlockedDate[] {
  return params.calendar.blockedDates.filter((blocked) => isWithin({ date: params.date, ...blocked })
    && appliesToPackage({ packageIds: blocked.packageIds, target: params.target, isLodgingOnly: false }));
}

// Nights from an arrival to the next `endWeekday` (a Sunday end from a Friday = 2; from a Sunday = 7).
export function nightsUntilWeekday(params: { readonly checkIn: string; readonly endWeekday: number }): number {
  return ((params.endWeekday - weekdayOfIso(params.checkIn) + DAYS_PER_WEEK) % DAYS_PER_WEEK) || DAYS_PER_WEEK;
}

function dayOffBlocking(params: { readonly daysOff: readonly StaffDayOff[]; readonly date: string; readonly role: 'arrival' | 'departure' }): StaffDayOff | undefined {
  const weekday = weekdayOfIso(params.date);
  return params.daysOff.find((dayOff) => dayOff.weekdays.includes(weekday) && (dayOff.blocks === DAY_OFF_BLOCK.BOTH || dayOff.blocks === params.role));
}

function applyShape(params: { readonly target: StayTarget; readonly shape: StayRuleShape; readonly date: string; readonly translate: BookingTranslate }): { readonly rules: StayResolution['rules']; readonly refusal: string | undefined } {
  const { target, shape, date, translate } = params;
  const base = target.details.booking;
  const nights = shape.endWeekday !== null ? nightsUntilWeekday({ checkIn: date, endWeekday: shape.endWeekday }) : shape.nights ?? base.nights;
  const rules = { ...base, startWeekdays: shape.startWeekdays, nights: target.kind === 'lodging' ? nights : base.nights };
  const isTooShort = target.kind === 'lodging' && shape.minNights !== null && nights !== null && nights < shape.minNights;
  const refusal = isTooShort && shape.endWeekday !== null
    ? translate('stay.rules.endsOnWeekdayTooShort', {
      endDay: onWeekday({ weekday: shape.endWeekday, translate }), minimumNights: String(shape.minNights), arrivalDay: onWeekday({ weekday: weekdayOfIso(date), translate }),
    })
    : isTooShort ? translate('stay.rules.minimumNights', { minimumNights: String(shape.minNights) }) : undefined;
  return { rules, refusal };
}

function startDayRefusal(params: {
  readonly target: StayTarget; readonly rules: StayResolution['rules']; readonly date: string; readonly seasonName: string | undefined; readonly translate: BookingTranslate;
}): string | undefined {
  if (isStartAllowed(params.rules, params.date)) return undefined;
  const { translate, target } = params;
  const isLodging = target.kind === 'lodging';
  const weekdays = describeWeekdays(params.rules.startWeekdays, translate);
  if (params.seasonName === undefined) return translate(isLodging ? 'stay.rules.startOnlyLodging' : 'stay.rules.startOnlyEvent', { packageName: target.packageName, weekdays });
  return translate(isLodging ? 'stay.rules.startOnlyInSeasonLodging' : 'stay.rules.startOnlyInSeasonEvent', { seasonName: params.seasonName, packageName: target.packageName, weekdays });
}

// "no domingo", "na sexta".
function onWeekday(params: { readonly weekday: number; readonly translate: BookingTranslate }): string {
  return weekdayPhrase({ group: 'weekdayAt', ...params });
}

function dayOffMessage(params: { readonly role: 'arrival' | 'departure'; readonly weekday: number; readonly label: string; readonly translate: BookingTranslate }): string {
  const weekdays = weekdayPhrase({ group: 'weekdayOn', weekday: params.weekday, translate: params.translate });
  const base = params.role === 'arrival' ? 'stay.rules.noArrivals' : 'stay.rules.noDepartures';
  return params.label ? params.translate(`${base}Labeled`, { weekdays, label: params.label }) : params.translate(base, { weekdays });
}

// The effective rules for an arrival (or an event) on `date`. `refusal` set = this date cannot be a start for the package.
// `isTeamOverride` (a negotiated quote the team converts) drops only the start weekday and the minimum nights; closed dates and days off still refuse.
export function resolveStayRules(params: {
  readonly target: StayTarget; readonly date: string; readonly calendar: StayCalendar; readonly translate?: BookingTranslate; readonly isTeamOverride?: boolean;
}): StayResolution {
  const { target, date, calendar } = params;
  const translate = params.translate ?? translateBookingPortuguese;
  const blocked = findBlockedDates({ calendar, target, date });
  const closed = blocked.find((entry) => entry.mode === BLOCKED_DATE_MODE.CLOSED);
  const special = blocked.find((entry) => entry.mode === BLOCKED_DATE_MODE.SPECIAL && entry.rule !== null);
  const season = special ? undefined : findSeason({ calendar, target, date });
  const shape = special?.rule ?? season;
  const shaped = shape ? applyShape({ target, shape, date, translate }) : { rules: target.details.booking, refusal: undefined };
  const dayOff = dayOffBlocking({ daysOff: calendar.daysOff, date, role: 'arrival' });
  const refusal = closed ? closedMessage({ closed, translate })
    : dayOff ? dayOffMessage({ role: 'arrival', weekday: weekdayOfIso(date), label: dayOff.label, translate })
      : params.isTeamOverride === true ? undefined
        : startDayRefusal({ target, rules: shaped.rules, date, seasonName: season?.name ?? special?.label, translate }) ?? shaped.refusal;
  return {
    rules: shaped.rules, minNights: params.isTeamOverride === true ? null : shape?.minNights ?? null, pricing: season?.pricing ?? target.details.pricing,
    season: season ? { id: season.id, name: season.name, notice: season.notice } : null,
    special: special ? { id: special.id, label: special.label } : null, refusal,
  };
}

function lastHeldDay(params: { readonly kind: BookingKind; readonly checkIn: string; readonly checkOut: string | null }): string {
  return params.checkOut ?? params.checkIn;
}

// The first closed day the period touches (a stay's departure day included: the house is shut that day).
function crossedClosedDate(params: { readonly calendar: StayCalendar; readonly target: StayTarget; readonly checkIn: string; readonly last: string }): BlockedDate | undefined {
  for (let day = params.checkIn; day <= params.last; day = shiftIsoDate(day, 1)) {
    const closed = findBlockedDates({ calendar: params.calendar, target: params.target, date: day }).find((entry) => entry.mode === BLOCKED_DATE_MODE.CLOSED);
    if (closed) return closed;
  }
  return undefined;
}

// The period of a request: the length the rules fix (a season's end weekday included), then the minimum, the departure
// day off and the closed dates it would cross. `violation` set = refused (the arrival refusal comes first).
export function resolveStayPeriod(params: {
  readonly target: StayTarget; readonly calendar: StayCalendar; readonly checkIn: string; readonly checkOut: string | null; readonly resolution?: StayResolution; readonly translate?: BookingTranslate;
  // Team override: the dates stay exactly as typed (what the hold blocks); no fixed-length or season snapping.
  readonly isTeamOverride?: boolean;
}): StayPeriod {
  const { target, calendar } = params;
  const translate = params.translate ?? translateBookingPortuguese;
  const resolution = params.resolution ?? resolveStayRules({ target, date: params.checkIn, calendar, translate });
  const dates = params.isTeamOverride === true ? { checkIn: params.checkIn, checkOut: params.checkOut }
    : applyFixedLength({ rules: resolution.rules, kind: target.kind, checkIn: params.checkIn, checkOut: params.checkOut });
  if (resolution.refusal) return { ...dates, violation: resolution.refusal };
  const nights = dates.checkOut === null ? 0 : Math.round((Date.parse(dates.checkOut) - Date.parse(dates.checkIn)) / 86_400_000);
  if (target.kind === 'lodging' && dates.checkOut !== null && resolution.minNights !== null && nights < resolution.minNights) {
    return { ...dates, violation: translate('stay.rules.minimumNights', { minimumNights: String(resolution.minNights) }) };
  }
  const departure = target.kind === 'lodging' ? dates.checkOut : null;
  const dayOff = departure === null ? undefined : dayOffBlocking({ daysOff: calendar.daysOff, date: departure, role: 'departure' });
  if (departure !== null && dayOff) return { ...dates, violation: dayOffMessage({ role: 'departure', weekday: weekdayOfIso(departure), label: dayOff.label, translate }) };
  const closed = crossedClosedDate({ calendar, target, checkIn: dates.checkIn, last: lastHeldDay({ kind: target.kind, ...dates }) });
  return { ...dates, violation: closed ? closedMessage({ closed, translate }) : undefined };
}

// "quarta a sexta, saída no domingo, mínimo de 2 diárias" — the season rule in plain words (panel list, bot, site).
export function describeStayShape(shape: StayRuleShape, translate: BookingTranslate = translateBookingPortuguese): string {
  return [
    translate('stay.rules.shapeEntry', { weekdays: describeWeekdays(shape.startWeekdays, translate) }),
    shape.endWeekday !== null ? translate('stay.rules.shapeExit', { endDay: onWeekday({ weekday: shape.endWeekday, translate }) })
      : shape.nights !== null ? translate('stay.rules.shapeFixedNights', { nights: shape.nights }) : '',
    shape.minNights !== null ? translate('stay.rules.shapeMinimumNights', { minimumNights: shape.minNights }) : '',
  ].filter(Boolean).join(', ');
}
