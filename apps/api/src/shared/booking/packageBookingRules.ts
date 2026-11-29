// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Booking rules of a package, pure: the API enforces them, the site and the panel use the same functions to draw the
// calendar and the estimate (relative import, no runtime dependency).
import { PRICING_MODE, type BookingRules, type CountRange, type PackageDetails, type PackagePricing, type PriceProfile, type ProfileMatch } from './packageDetails.types';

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
export function maximumGuestsOf(params: { readonly rules: BookingRules; readonly capacityLimit: number | undefined; readonly pricing?: PackagePricing | undefined }): number | undefined {
  return params.rules.maxGuests ?? (params.pricing ? profileGuestLimit(params.pricing) : undefined) ?? params.capacityLimit;
}

export type PartyComposition = { readonly adults: number; readonly children: number; readonly hasPet?: boolean | undefined };

function isInRange(range: CountRange | undefined, count: number): boolean {
  return range === undefined || (count >= range.min && count <= range.max);
}

function fitsComposition(match: ProfileMatch, party: PartyComposition): boolean {
  return isInRange(match.adults, party.adults) && isInRange(match.children, party.children);
}

// Profiles chosen from the party: the package prices by profile and every profile carries match rules.
export function hasAutomaticProfiles(pricing: PackagePricing): boolean {
  return pricing.mode === PRICING_MODE.PROFILE && pricing.profiles.length > 0 && pricing.profiles.every((profile) => profile.match !== undefined);
}

// The pet question only makes sense for a party that some pet profile takes.
export function canAskAboutPet(params: { readonly pricing: PackagePricing; readonly party: PartyComposition }): boolean {
  return hasAutomaticProfiles(params.pricing) && params.pricing.profiles.some((profile) => profile.match?.requiresPet === true && fitsComposition(profile.match, params.party));
}

// The profile for this party: a pet profile only with a pet (and only if the party can take one), the others without.
export function matchProfile(params: { readonly pricing: PackagePricing; readonly party: PartyComposition }): PriceProfile | undefined {
  if (!hasAutomaticProfiles(params.pricing)) return undefined;
  const hasPet = params.party.hasPet === true && canAskAboutPet(params);
  return params.pricing.profiles.find((profile) => profile.match !== undefined && fitsComposition(profile.match, params.party) && (profile.match.requiresPet === true) === hasPet);
}

// The most people the profiles take together (undefined when a profile has an open range).
export function profileGuestLimit(pricing: PackagePricing): number | undefined {
  if (!hasAutomaticProfiles(pricing)) return undefined;
  let limit = 0;
  for (const profile of pricing.profiles) {
    const { adults, children } = profile.match ?? {};
    if (adults === undefined || children === undefined) return undefined;
    limit = Math.max(limit, adults.max + children.max);
  }
  return limit;
}

function describeRange(range: CountRange | undefined, nouns: { readonly one: string; readonly many: string; readonly none: string }): string {
  if (range === undefined) return '';
  if (range.max === 0) return nouns.none;
  const amount = range.min === range.max ? String(range.max) : `${range.min}–${range.max}`;
  return `${amount} ${range.max === 1 ? nouns.one : nouns.many}`;
}

// "2 adultos · 1–2 crianças · com pet", in plain words for the panel and the bot.
export function describeProfileMatch(match: ProfileMatch): string {
  return [
    describeRange(match.adults, { one: 'adulto', many: 'adultos', none: 'sem adultos' }),
    describeRange(match.children, { one: 'criança', many: 'crianças', none: 'sem crianças' }),
    match.requiresPet === true ? 'com pet' : '',
  ].filter(Boolean).join(' · ');
}

export const PROFILE_NO_MATCH_MESSAGE = 'Para essa composição, fale com a equipe';

const MINIMUM_RUN_LENGTH = 3;

// A run inside the Sunday-first week reads "segunda a quinta"; any other group is listed in calendar order starting Monday ("sex, sáb e dom").
export function describeWeekdays(weekdays: readonly number[]): string {
  if (weekdays.length === 0 || weekdays.length === 7) return 'todos os dias';
  const sunday = [...weekdays].sort((left, right) => left - right);
  const isRun = sunday.every((day, index) => index === 0 || day === (sunday[index - 1] ?? -2) + 1);
  if (isRun && sunday.length >= MINIMUM_RUN_LENGTH) return `${WEEKDAY_LONG[sunday[0] ?? 0]} a ${WEEKDAY_LONG[sunday.at(-1) ?? 0]}`;
  const mondayFirst = [...weekdays].sort((left, right) => ((left + 6) % 7) - ((right + 6) % 7));
  if (mondayFirst.length <= 2) return mondayFirst.map((day) => WEEKDAY_LONG[day]).join(' e ');
  const names = mondayFirst.map((day) => WEEKDAY_SHORT[day]);
  return `${names.slice(0, -1).join(', ')} e ${names.at(-1)}`;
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
// `baseNights` = the package's own fixed length: a profile price is for that stay, so a longer one (a season that lets the
// guest arrive on Wednesday) is charged pro rata per night.
export function estimatePrice(params: {
  readonly pricing: PackagePricing; readonly kind: BookingKind;
  readonly checkIn: string; readonly checkOut: string | null; readonly optionKey?: string | null | undefined; readonly baseNights?: number | null | undefined;
}): PriceEstimate | undefined {
  const { pricing } = params;
  if (pricing.mode === PRICING_MODE.PROFILE) {
    const profile = pricing.profiles.find((candidate) => candidate.key === params.optionKey);
    if (!profile) return undefined;
    const nights = chargedDays(params).length;
    const isProRata = params.kind === 'lodging' && params.baseNights !== undefined && params.baseNights !== null && params.baseNights > 0 && nights !== params.baseNights;
    const totalCents = isProRata ? Math.round((profile.priceCents * nights) / (params.baseNights ?? 1)) : profile.priceCents;
    return { totalCents, optionKey: profile.key, optionLabel: profile.label };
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
