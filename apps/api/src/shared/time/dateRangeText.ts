// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { dateTextToSlashForm } from '@/shared/time/dateText';

export type DateRangeText = { readonly checkIn: string; readonly checkOut: string };

type DatePart = { readonly day: number; readonly month: number | undefined; readonly year: string | undefined };

const LEADING_WORDS = /^(?:de |do dia |do |da |dia |from |del |desde |entrada |check ?in |el |on |the )/;
const NUMERIC_DATE = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?$/;
const BARE_DAY = /^(\d{1,2})(?:st|nd|rd|th|º|°|o)?$/;
const RANGE_SEPARATOR = /\s*(?:\n+|[;~→—–]|->|\s-\s|(?<=\d)-(?=\d)|\s+(?:a|ao|ate|e|to|until|through|thru|and|al|hasta|y)\s+)\s*/;
const YEAR_ONLY = /^(?:de |em |in |en |do ano |ano |year |del )?(20\d{2})(?:年)?$/;
const MONTH_DAY_LIMIT = 31;
const MONTH_LIMIT = 12;

function prepare(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[到至]/g, ' to ').replace(/\r/g, '').replace(/[^\S\n]+/g, ' ').trim();
}

function toDatePart(rawToken: string): DatePart | undefined {
  const token = rawToken.replace(LEADING_WORDS, '').replace(/^(?:ao dia |ao |a )/, '').trim();
  const slash = NUMERIC_DATE.exec(token) ?? NUMERIC_DATE.exec(dateTextToSlashForm(token) ?? '');
  if (slash) return { day: Number(slash[1]), month: Number(slash[2]), year: slash[3] };
  const bare = BARE_DAY.exec(token);
  return bare ? { day: Number(bare[1]), month: undefined, year: undefined } : undefined;
}

function isValidDay(part: DatePart): boolean {
  return part.day >= 1 && part.day <= MONTH_DAY_LIMIT && (part.month === undefined || (part.month >= 1 && part.month <= MONTH_LIMIT));
}

const pad = (value: number): string => String(value).padStart(2, '0');
const orderOf = (month: number, day: number): number => month * 100 + day;
const fullYearOf = (year: string): number => Number(year.length === 2 ? `20${year}` : year);
const withYear = (params: { readonly day: number; readonly month: number; readonly year: number | undefined }): string =>
  `${pad(params.day)}/${pad(params.month)}${params.year === undefined ? '' : `/${params.year}`}`;

// "23/12\n26/12", "23 a 26/12", "de 23/12 até 26/12/2026", "23 de dezembro a 26 de dezembro", "Dec 23 to Dec 26", "12月23日到12月26日" → both dates
// in the slash form the flow's date question reads. A bare first day takes the month of the second; a year given on one side is shared.
// Anything that is not exactly two dates (a single date, three dates, free text) is not a range.
export function splitDateRange(text: string): DateRangeText | undefined {
  const parts = prepare(text).replace(LEADING_WORDS, '').split(RANGE_SEPARATOR).map((part) => part.trim()).filter((part) => part !== '');
  if (parts.length !== 2) return undefined;
  const first = toDatePart(parts[0] ?? '');
  const second = toDatePart(parts[1] ?? '');
  if (!first || !second || second.month === undefined || !isValidDay(first) || !isValidDay(second)) return undefined;
  const firstMonth = first.month ?? second.month;
  const firstOrder = orderOf(firstMonth, first.day);
  const secondOrder = orderOf(second.month, second.day);
  const secondYear = second.year === undefined ? undefined : fullYearOf(second.year);
  const firstYear = first.year === undefined ? undefined : fullYearOf(first.year);
  const checkInYear = firstYear ?? (secondYear === undefined ? undefined : secondYear - (firstOrder > secondOrder ? 1 : 0));
  const checkOutYear = secondYear ?? (checkInYear === undefined ? undefined : checkInYear + (secondOrder < firstOrder ? 1 : 0));
  return {
    checkIn: withYear({ day: first.day, month: firstMonth, year: checkInYear }),
    checkOut: withYear({ day: second.day, month: second.month, year: checkOutYear }),
  };
}

// "2026", "de 2026", "em 2026", "in 2026", "del 2026": the guest answered only the year of a date.
export function isYearOnlyAnswer(text: string): boolean {
  return YEAR_ONLY.test(prepare(text));
}
