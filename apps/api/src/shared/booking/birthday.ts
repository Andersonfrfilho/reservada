// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Pure (imports only the booking text): the API, the panel and the site share this file. A birth date is 'YYYY-MM-DD'; staff-only, never exported.
import { translateBookingPortuguese, type BookingTranslate } from './bookingText';

export const BIRTH_DATE_PURPOSE = 'Opcional — usamos para preparar surpresas e ofertas personalizadas';

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MILLISECONDS_PER_DAY = 86_400_000;

export const NEAR_BIRTHDAY_DAYS = 7;
export const MAXIMUM_AGE_YEARS = 120;
// How far a child companion's birth date may be from the age the booking holds before the form warns (never blocks).
export const CHILD_AGE_TOLERANCE_YEARS = 1;

type DateParts = { readonly year: number; readonly month: number; readonly day: number };

export function parseIsoDate(value: string | null | undefined): DateParts | undefined {
  const match = ISO_DATE_PATTERN.exec(value ?? '');
  if (!match) return undefined;
  const parts = { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  const isReal = date.getUTCFullYear() === parts.year && date.getUTCMonth() === parts.month - 1 && date.getUTCDate() === parts.day;
  return isReal ? parts : undefined;
}

export function ageOn(birthDate: string, isoDate: string): number | undefined {
  const birth = parseIsoDate(birthDate);
  const on = parseIsoDate(isoDate);
  if (!birth || !on) return undefined;
  const hadBirthday = on.month > birth.month || (on.month === birth.month && on.day >= birth.day);
  return on.year - birth.year - (hadBirthday ? 0 : 1);
}

// Not in the future and not older than MAXIMUM_AGE_YEARS, judged on `today` ('YYYY-MM-DD').
export function birthDateProblem(params: { readonly birthDate: string; readonly today: string; readonly translate?: BookingTranslate }): string | undefined {
  const translate = params.translate ?? translateBookingPortuguese;
  if (!parseIsoDate(params.birthDate)) return translate('stay.form.birthDateInvalid');
  if (params.birthDate > params.today) return translate('stay.form.birthDateInFuture');
  const age = ageOn(params.birthDate, params.today);
  if (age === undefined || age > MAXIMUM_AGE_YEARS) return translate('stay.form.birthDateTooOld', { years: MAXIMUM_AGE_YEARS });
  return undefined;
}

// 'YYYY-MM-DD' -> 'DD/MM/AAAA'
export function formatBirthDate(birthDate: string | null | undefined): string {
  const parts = parseIsoDate(birthDate);
  return parts ? `${String(parts.day).padStart(2, '0')}/${String(parts.month).padStart(2, '0')}/${String(parts.year).padStart(4, '0')}` : '';
}

// '1990-03-14' -> '14/03'
export function formatBirthday(birthDate: string | null | undefined): string {
  return formatBirthDate(birthDate).slice(0, 5);
}

// '1990-03-14' -> '03-14' (what the zodiac sign and the birthday timing look at)
export function birthdayOf(birthDate: string | null | undefined): string | undefined {
  const parts = parseIsoDate(birthDate);
  return parts ? `${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}` : undefined;
}

// What the user typed -> 'DD/MM/AAAA' mask (digits only, slashes added as they go).
export function maskBirthDate(text: string): string {
  const digits = text.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

// A complete, real 'DD/MM/AAAA' -> ISO; anything else -> ''.
export function birthDateFromMask(masked: string): string {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(masked);
  if (!match) return '';
  const iso = `${match[3]}-${match[2]}-${match[1]}`;
  return parseIsoDate(iso) ? iso : '';
}

function toUtcDay(isoDate: string): number | undefined {
  const parts = parseIsoDate(isoDate);
  return parts ? Math.floor(Date.UTC(parts.year, parts.month - 1, parts.day) / MILLISECONDS_PER_DAY) : undefined;
}

// Feb 29 on a year without it is celebrated on Feb 28.
function birthdayInYear(params: { readonly month: number; readonly day: number; readonly year: number }): number {
  const isLeapYear = new Date(Date.UTC(params.year, 1, 29)).getUTCMonth() === 1;
  const day = params.month === 2 && params.day === 29 && !isLeapYear ? 28 : params.day;
  return Math.floor(Date.UTC(params.year, params.month - 1, day) / MILLISECONDS_PER_DAY);
}

export type BirthdayTiming = { readonly kind: 'during' | 'near'; readonly daysFromStay: number };

// 'during': the birthday falls between check-in and check-out (a stay that wraps the year works); 'near': within `nearDays` before check-in or after check-out.
export function birthdayTiming(params: { readonly birthDate: string | null | undefined; readonly checkIn: string; readonly checkOut: string | null; readonly nearDays?: number }): BirthdayTiming | undefined {
  const birth = parseIsoDate(params.birthDate);
  const start = toUtcDay(params.checkIn);
  if (!birth || start === undefined) return undefined;
  const end = (params.checkOut ? toUtcDay(params.checkOut) : undefined) ?? start;
  const nearDays = params.nearDays ?? NEAR_BIRTHDAY_DAYS;
  const firstYear = new Date(start * MILLISECONDS_PER_DAY).getUTCFullYear() - 1;
  const lastYear = new Date(end * MILLISECONDS_PER_DAY).getUTCFullYear() + 1;
  let nearest: BirthdayTiming | undefined;
  for (let year = firstYear; year <= lastYear; year += 1) {
    const day = birthdayInYear({ month: birth.month, day: birth.day, year });
    if (day >= start && day <= end) return { kind: 'during', daysFromStay: 0 };
    const distance = day < start ? start - day : day - end;
    if (distance <= nearDays && (nearest === undefined || distance < nearest.daysFromStay)) nearest = { kind: 'near', daysFromStay: distance };
  }
  return nearest;
}

// Minimum age of an item: `undefined` = nothing to check; a missing birth date is its own answer (the caller asks for it).
export type MinimumAgeCheck = 'ok' | 'birth-date-missing' | 'too-young';

export function checkMinimumAge(params: { readonly minimumAge: number | undefined; readonly birthDate: string | null | undefined; readonly onDate: string }): MinimumAgeCheck {
  if (params.minimumAge === undefined || params.minimumAge <= 0) return 'ok';
  if (!params.birthDate) return 'birth-date-missing';
  const age = ageOn(params.birthDate, params.onDate);
  return age !== undefined && age >= params.minimumAge ? 'ok' : 'too-young';
}

// A child companion's birth date should match the age the booking holds for that child at check-in (within a year); the forms warn, the server does not refuse.
export function childAgeMismatch(params: { readonly birthDate: string; readonly childAge: number | null; readonly checkIn: string }): boolean {
  const age = ageOn(params.birthDate, params.checkIn);
  return age !== undefined && params.childAge !== null && Math.abs(age - params.childAge) > CHILD_AGE_TOLERANCE_YEARS;
}
