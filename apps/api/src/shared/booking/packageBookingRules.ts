// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Booking rules of a package, pure: the API enforces them, the site and the panel use the same functions to draw the
// calendar and the estimate (relative import, no runtime dependency).
import { PRICING_MODE, type BookingRules, type PackageDetails, type PackagePricing } from './packageDetails.types';

export type BookingKind = 'lodging' | 'event';

const WEEKDAY_LONG = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'] as const;
const WEEKDAY_SHORT = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'] as const;
const MILLISECONDS_PER_DAY = 86_400_000;

function toUtc(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00Z`);
}

export function shiftIsoDate(isoDate: string, days: number): string {
  return new Date(toUtc(isoDate).getTime() + days * MILLISECONDS_PER_DAY).toISOString().slice(0, 10);
}

export function weekdayOfIso(isoDate: string): number {
  return toUtc(isoDate).getUTCDay();
}

function daysBetween(from: string, to: string): number {
  return Math.round((toUtc(to).getTime() - toUtc(from).getTime()) / MILLISECONDS_PER_DAY);
}

export function isStartAllowed(rules: BookingRules, isoDate: string): boolean {
  return rules.startWeekdays.length === 0 || rules.startWeekdays.includes(weekdayOfIso(isoDate));
}

// Snaps the end to the fixed length (fixed weekend: Friday → Sunday). An event of one day keeps no end date.
export function applyFixedLength(params: { readonly rules: BookingRules; readonly kind: BookingKind; readonly checkIn: string; readonly checkOut: string | null }): { readonly checkIn: string; readonly checkOut: string | null } {
  const { rules, kind, checkIn } = params;
  if (kind === 'lodging' && rules.nights !== null) return { checkIn, checkOut: shiftIsoDate(checkIn, rules.nights) };
  if (kind === 'event' && rules.eventDays !== null) return { checkIn, checkOut: rules.eventDays > 1 ? shiftIsoDate(checkIn, rules.eventDays - 1) : null };
  return { checkIn, checkOut: params.checkOut };
}

// The guest limit: the explicit rule wins over the number read from the free capacity text.
export function maximumGuestsOf(params: { readonly rules: BookingRules; readonly capacityLimit: number | undefined }): number | undefined {
  return params.rules.maxGuests ?? params.capacityLimit;
}

export function describeWeekdays(weekdays: readonly number[]): string {
  if (weekdays.length === 0 || weekdays.length === 7) return 'todos os dias';
  const sorted = [...weekdays].sort((left, right) => left - right);
  const isRun = sorted.every((day, index) => index === 0 || day === (sorted[index - 1] ?? -2) + 1);
  if (isRun && sorted.length > 2) return `${WEEKDAY_LONG[sorted[0] ?? 0]} a ${WEEKDAY_LONG[sorted.at(-1) ?? 0]}`;
  if (sorted.length <= 2) return sorted.map((day) => WEEKDAY_LONG[day]).join(' e ');
  return sorted.map((day) => WEEKDAY_SHORT[day]).join(', ');
}

// The reason a start date, a length or a group does not fit the package (Portuguese, shown as is), or undefined.
export function findBookingViolation(params: {
  readonly rules: BookingRules; readonly kind: BookingKind; readonly checkIn: string; readonly guests: number; readonly packageName: string;
}): string | undefined {
  const { rules, packageName } = params;
  if (!isStartAllowed(rules, params.checkIn)) {
    const role = params.kind === 'lodging' ? 'A entrada' : 'O evento';
    return `${role} do pacote ${packageName} é só em: ${describeWeekdays(rules.startWeekdays)}`;
  }
  if (rules.minGuests !== null && params.guests < rules.minGuests) return `O pacote ${packageName} é para no mínimo ${rules.minGuests} pessoas`;
  return undefined;
}

function formatClock(time: string): string {
  const [hours = '0', minutes = '00'] = time.split(':');
  return minutes === '00' ? `${Number(hours)}h` : `${Number(hours)}h${minutes}`;
}

// "Sexta 10h → domingo 18h" for a fixed weekend; "Entrada a partir das 14h · saída até 11h" otherwise; events: "Das 13h às 23h".
export function describeSchedule(params: { readonly rules: BookingRules; readonly kind: BookingKind }): string {
  const { rules } = params;
  if (params.kind === 'event') {
    const window = rules.eventStartTime && rules.eventEndTime ? `das ${formatClock(rules.eventStartTime)} às ${formatClock(rules.eventEndTime)}` : '';
    const firstDay = rules.startWeekdays.length === 1 ? rules.startWeekdays[0] : undefined;
    if (rules.eventDays !== null && rules.eventDays > 1 && firstDay !== undefined) {
      return capitalize(`${WEEKDAY_LONG[firstDay]} a ${WEEKDAY_LONG[(firstDay + rules.eventDays - 1) % 7]}${window ? `, ${window}` : ''}`);
    }
    return capitalize(window);
  }
  const firstDay = rules.startWeekdays.length === 1 ? rules.startWeekdays[0] : undefined;
  if (rules.nights !== null && firstDay !== undefined) {
    const arrival = `${WEEKDAY_LONG[firstDay]}${rules.checkInTime ? ` ${formatClock(rules.checkInTime)}` : ''}`;
    const departure = `${WEEKDAY_LONG[(firstDay + rules.nights) % 7]}${rules.checkOutTime ? ` ${formatClock(rules.checkOutTime)}` : ''}`;
    return capitalize(`${arrival} → ${departure}`);
  }
  const parts = [
    rules.checkInTime ? `entrada a partir das ${formatClock(rules.checkInTime)}` : '',
    rules.checkOutTime ? `saída até ${formatClock(rules.checkOutTime)}` : '',
  ].filter(Boolean);
  return capitalize(parts.join(' · '));
}

const WEEKEND_START_WEEKDAY = 5;
const WEEKEND_NIGHTS = 2;

// "Fim de semana · sexta 10h a domingo 18h" for a stay that starts on Friday and lasts two nights; empty for any other shape.
export function describeWeekendStay(rules: BookingRules): string {
  if (rules.nights !== WEEKEND_NIGHTS || rules.startWeekdays.length !== 1 || rules.startWeekdays[0] !== WEEKEND_START_WEEKDAY) return '';
  const arrival = `${WEEKDAY_LONG[WEEKEND_START_WEEKDAY]}${rules.checkInTime ? ` ${formatClock(rules.checkInTime)}` : ''}`;
  const departure = `${WEEKDAY_LONG[(WEEKEND_START_WEEKDAY + WEEKEND_NIGHTS) % 7]}${rules.checkOutTime ? ` ${formatClock(rules.checkOutTime)}` : ''}`;
  return `Fim de semana · ${arrival} a ${departure}`;
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// Days that are charged: each night of a stay, each day of an event (inclusive).
function chargedDays(params: { readonly kind: BookingKind; readonly checkIn: string; readonly checkOut: string | null }): string[] {
  const { kind, checkIn, checkOut } = params;
  const count = kind === 'lodging' ? Math.max(daysBetween(checkIn, checkOut ?? checkIn), 1) : daysBetween(checkIn, checkOut ?? checkIn) + 1;
  return Array.from({ length: count }, (_, index) => shiftIsoDate(checkIn, index));
}

export type PriceEstimate = { readonly totalCents: number; readonly optionKey: string | null; readonly optionLabel: string | null };

// Estimate at request time (the team confirms the final value): profile = price of the stay; weekday = sum of the
// day/night prices. A single price is not estimated: it may be per night or per stay, so it stays "a partir de".
export function estimatePrice(params: {
  readonly pricing: PackagePricing; readonly kind: BookingKind;
  readonly checkIn: string; readonly checkOut: string | null; readonly optionKey?: string | null | undefined;
}): PriceEstimate | undefined {
  const { pricing } = params;
  if (pricing.mode === PRICING_MODE.PROFILE) {
    const profile = pricing.profiles.find((candidate) => candidate.key === params.optionKey);
    return profile ? { totalCents: profile.priceCents, optionKey: profile.key, optionLabel: profile.label } : undefined;
  }
  if (pricing.mode === PRICING_MODE.WEEKDAY) {
    let total = 0;
    for (const day of chargedDays(params)) {
      const band = pricing.weekdayPrices.find((candidate) => candidate.weekdays.includes(weekdayOfIso(day)));
      if (!band) return undefined;
      total += band.priceCents;
    }
    return { totalCents: total, optionKey: null, optionLabel: null };
  }
  return undefined;
}

// The lowest price a guest can pay ("a partir de"); null = on request.
export function lowestPriceCents(params: { readonly pricing: PackagePricing; readonly basePriceCents: number | null }): number | null {
  const { pricing } = params;
  const candidates = pricing.mode === PRICING_MODE.PROFILE ? pricing.profiles.map((profile) => profile.priceCents)
    : pricing.mode === PRICING_MODE.WEEKDAY ? pricing.weekdayPrices.map((band) => band.priceCents) : [];
  if (candidates.length === 0) return params.basePriceCents;
  return Math.min(...candidates);
}

export function hasPriceVariants(details: PackageDetails): boolean {
  return details.pricing.mode !== PRICING_MODE.FIXED;
}
