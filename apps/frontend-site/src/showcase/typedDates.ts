// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { t } from '../i18n/messages';
import { crossesBlockedDays, type BlockedDays } from './bookedNights';
import type { DateRange } from './hooks/dateRange.types';
import type { StartRule } from './packageCalendar';
import { toIso } from './stayDates';

const FULL_LENGTH = 10;

// "0112" → "01/12", "01122026" → "01/12/2026": digits only, slashes added as the guest types.
export function maskTypedDate(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  return digits.length <= 4 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

export function isTypedDateComplete(text: string): boolean {
  return text.length === FULL_LENGTH;
}

// dd/mm/aaaa that exists on the calendar (31/02 is not a date); undefined otherwise.
export function parseTypedDate(text: string): Date | undefined {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
  if (match === null) return undefined;
  const [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? date : undefined;
}

export type TypedDateContext = {
  readonly range: DateRange;
  readonly today: Date;
  readonly blocked: BlockedDays;
  readonly isInclusive: boolean;
  readonly isSingleDate: boolean;
  readonly isDayClosed: ((date: Date) => boolean) | undefined;
  readonly startRule: StartRule | undefined;
};

export type TypedDateOutcome = { readonly range: DateRange; readonly error?: undefined } | { readonly error: string; readonly range?: undefined };

// What typing one edge of the range means, under the same rules the calendar draws: held days, closed days and the package's
// and company calendar's start/end rules. A refusal carries its reason in the guest's language.
export function applyTypedDate(params: { readonly edge: 'in' | 'out'; readonly text: string; readonly context: TypedDateContext }): TypedDateOutcome {
  const { edge, text, context } = params;
  const date = parseTypedDate(text);
  if (date === undefined) return { error: t('booking.dates.typeFormat') };
  if (date < context.today) return { error: t('booking.dates.typePast') };
  const { range, blocked, isInclusive, startRule } = context;
  if (edge === 'out') {
    const { checkIn } = range;
    if (checkIn === undefined) return { error: t('booking.dates.typeNeedsIn') };
    if (date <= checkIn) return { error: t('booking.dates.typeEndAfterIn') };
    if (crossesBlockedDays({ checkIn, checkOut: date, blocked, isInclusive })) return { error: t('booking.dates.typeHeld') };
    const refusal = startRule?.refusalOf(checkIn, date);
    return refusal === undefined ? { range: { checkIn, checkOut: date } } : { error: refusal };
  }
  if (context.isDayClosed?.(date) === true) return { error: t('booking.dates.typeClosed') };
  if (context.isSingleDate) return { range: { checkIn: date, checkOut: undefined } };
  if (blocked.has(toIso(date))) return { error: t('booking.dates.typeHeld') };
  const fixedEnd = startRule?.endFor(date);
  const refusal = startRule?.refusalOf(date, fixedEnd);
  if (refusal !== undefined) return { error: refusal };
  if (fixedEnd !== undefined) {
    return crossesBlockedDays({ checkIn: date, checkOut: fixedEnd, blocked, isInclusive }) ? { error: t('booking.dates.typeHeld') } : { range: { checkIn: date, checkOut: fixedEnd } };
  }
  // A free length keeps the end already chosen when it still fits the new start.
  const keptEnd = range.checkOut !== undefined && range.checkOut > date && !crossesBlockedDays({ checkIn: date, checkOut: range.checkOut, blocked, isInclusive }) && startRule?.refusalOf(date, range.checkOut) === undefined ? range.checkOut : undefined;
  return { range: { checkIn: date, checkOut: keptEnd } };
}

const SUGGESTION_HORIZON_DAYS = 28;

// The closest date to `from` (later days first on a tie) that `isOk` accepts, so a refusal can offer a one-tap alternative.
export function nearestValidDate(params: { readonly from: Date; readonly today: Date; readonly isOk: (date: Date) => boolean }): Date | undefined {
  for (let offset = 1; offset <= SUGGESTION_HORIZON_DAYS; offset += 1) {
    for (const direction of [1, -1]) {
      const candidate = new Date(params.from.getFullYear(), params.from.getMonth(), params.from.getDate() + direction * offset);
      if (candidate >= params.today && params.isOk(candidate)) return candidate;
    }
  }
  return undefined;
}
