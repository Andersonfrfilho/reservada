// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Booking rules of a package, pure: the API enforces them, the site and the panel use the same functions to draw the
// calendar and the estimate (relative import, no runtime dependency).
import { translateBookingPortuguese, WEEKDAY_KEYS, type BookingTranslate } from './bookingText';
import { PRICING_MODE, type BookingRules, type CompositionPricing, type CountRange, type PackageDetails, type PackagePricing, type PriceProfile, type ProfileMatch } from './packageDetails.types';

export type BookingKind = 'lodging' | 'event';


export function weekdayLongName(params: { readonly weekday: number; readonly translate: BookingTranslate }): string {
  return params.translate(`stay.rules.weekdayLong.${WEEKDAY_KEYS[params.weekday] ?? 'sun'}`);
}

function weekdayShortName(params: { readonly weekday: number; readonly translate: BookingTranslate }): string {
  return params.translate(`stay.rules.weekdayShort.${WEEKDAY_KEYS[params.weekday] ?? 'sun'}`);
}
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

export type PartyComposition = { readonly adults: number; readonly children: number; readonly hasPet?: boolean | undefined; readonly babies?: number | undefined };

function isInRange(range: CountRange | undefined, count: number): boolean {
  return range === undefined || (count >= range.min && count <= range.max);
}

function fitsComposition(match: ProfileMatch, party: PartyComposition): boolean {
  return isInRange(match.adults, party.adults) && isInRange(match.children, party.children);
}

// Profiles chosen from the party: the package prices by profile and every profile carries match rules.
export function hasAutomaticProfiles(pricing: PackagePricing): boolean {
  if (pricing.composition !== undefined) return true;
  return pricing.mode === PRICING_MODE.PROFILE && pricing.profiles.length > 0 && pricing.profiles.every((profile) => profile.match !== undefined);
}

// The pet question only makes sense for a party that some pet profile takes.
export function canAskAboutPet(params: { readonly pricing: PackagePricing; readonly party: PartyComposition }): boolean {
  if (params.pricing.composition) return params.pricing.composition.petCents > 0;
  return hasAutomaticProfiles(params.pricing) && params.pricing.profiles.some((profile) => profile.match?.requiresPet === true && fitsComposition(profile.match, params.party));
}

// The profile for this party: a pet profile only with a pet (and only if the party can take one), the others without.
export function matchProfile(params: { readonly pricing: PackagePricing; readonly party: PartyComposition }): PriceProfile | undefined {
  if (!hasAutomaticProfiles(params.pricing)) return undefined;
  const hasPet = params.party.hasPet === true && canAskAboutPet(params);
  return params.pricing.profiles.find((profile) => profile.match !== undefined && fitsComposition(profile.match, params.party) && (profile.match.requiresPet === true) === hasPet);
}

export type PriceLine = { readonly label: string; readonly cents: number };
export type CompositionQuote = { readonly totalCents: number; readonly lines: readonly PriceLine[] };

export type ProfileQuote = {
  // A composition quote carries a synthetic profile (key `composition`) whose price is the whole total, so `extraCents` is 0.
  readonly profile: PriceProfile;
  readonly extraCents: number;
  // The itemized price of a composition (empty for a plain profile).
  readonly lines: readonly PriceLine[];
};

export const COMPOSITION_OPTION_KEY = 'composition';

// "2 adultos" / "Casal (2 adultos)": the base line is named by the package's data.
function baseLineLabel(params: { readonly composition: CompositionPricing; readonly translate: BookingTranslate }): string {
  const adults = params.translate('stay.rules.profileAdults', { amount: String(params.composition.baseAdults), max: params.composition.baseAdults });
  return params.composition.baseLabel ? `${params.composition.baseLabel} (${adults})` : adults;
}

// The itemized total for who comes, from the package's `composition` rules; undefined = nothing covers this party (the team is called).
// Adults: the base price, then each adult past it at its step price. Children (babies apart): the first matching flat rule for the
// adults and the number of children, otherwise a price each. Babies and a pet have their own line.
export function priceComposition(params: { readonly composition: CompositionPricing; readonly party: PartyComposition; readonly translate?: BookingTranslate }): CompositionQuote | undefined {
  const { composition, party } = params;
  const translate = params.translate ?? translateBookingPortuguese;
  if (party.adults < composition.baseAdults) return undefined;
  const extraCount = party.adults - composition.baseAdults;
  if (extraCount > 0 && composition.extraAdults.length === 0) return undefined;
  const babies = Math.min(party.babies ?? 0, party.children);
  const children = party.children - babies;
  const lines: PriceLine[] = [{ label: baseLineLabel({ composition, translate }), cents: composition.baseCents }];
  for (let index = 0; index < extraCount; index += 1) {
    const step = composition.extraAdults[Math.min(index, composition.extraAdults.length - 1)];
    lines.push({ label: translate('stay.rules.priceExtraAdult'), cents: step?.cents ?? 0 });
  }
  if (children > 0) {
    const rule = composition.childRules.find((candidate) => candidate.whenAdults === party.adults && children <= candidate.upToChildren);
    lines.push({ label: translate('stay.rules.priceChildren', { count: children }), cents: rule ? rule.flatCents : children * composition.childEachCents });
  }
  if (babies > 0) lines.push({ label: translate('stay.rules.priceBabies', { count: babies }), cents: babies * composition.babyCents });
  if (party.hasPet === true && composition.petCents > 0) lines.push({ label: translate('stay.rules.pricePet'), cents: composition.petCents });
  return { totalCents: lines.reduce((sum, line) => sum + line.cents, 0), lines };
}

// The party lines plus one adjustment line when the total differs from their sum (holiday nights, pro rata): the lines always add up to the total.
export function withAdjustmentLine(params: { readonly lines: readonly PriceLine[]; readonly totalCents: number; readonly translate?: BookingTranslate | undefined }): readonly PriceLine[] {
  const difference = params.totalCents - params.lines.reduce((sum, line) => sum + line.cents, 0);
  if (difference === 0) return params.lines;
  return [...params.lines, { label: (params.translate ?? translateBookingPortuguese)('stay.rules.priceAdjustment'), cents: difference }];
}

// One item per line ("Casal (2 adultos): R$ 2.100,00") and the total on its own line; `markTotal` wraps that last line (WhatsApp bold).
export function describePriceLines(params: {
  readonly quote: Pick<CompositionQuote, 'totalCents' | 'lines'>; readonly formatMoney: (cents: number) => string;
  readonly translate?: BookingTranslate | undefined; readonly markTotal?: ((text: string) => string) | undefined;
}): string {
  const translate = params.translate ?? translateBookingPortuguese;
  const items = params.quote.lines.map((line) => `${line.label}: ${params.formatMoney(line.cents)}`);
  const total = `${translate('stay.rules.priceTotal')}: ${params.formatMoney(params.quote.totalCents)}`;
  return [...items, params.markTotal ? params.markTotal(total) : total].join('\n');
}

// "2 adultos · 1 criança · com pet"
export function describeCompositionParty(params: { readonly party: PartyComposition; readonly translate?: BookingTranslate }): string {
  const translate = params.translate ?? translateBookingPortuguese;
  const { party } = params;
  return [
    translate('stay.rules.profileAdults', { amount: String(party.adults), max: party.adults }),
    party.children > 0 ? translate('stay.rules.profileChildren', { amount: String(party.children), max: party.children }) : '',
    party.hasPet === true ? translate('stay.rules.profileWithPet') : '',
  ].filter(Boolean).join(' · ');
}

// The profile of the party: an exact profile, or (with `composition`) the total from the composition rules. Undefined = call the team.
export function quoteProfile(params: { readonly pricing: PackagePricing; readonly party: PartyComposition; readonly translate?: BookingTranslate }): ProfileQuote | undefined {
  const { pricing, party } = params;
  if (pricing.composition) {
    const quote = priceComposition({ composition: pricing.composition, party, ...(params.translate ? { translate: params.translate } : {}) });
    return quote ? { profile: { key: COMPOSITION_OPTION_KEY, label: describeCompositionParty({ party, ...(params.translate ? { translate: params.translate } : {}) }), priceCents: quote.totalCents }, extraCents: 0, lines: quote.lines } : undefined;
  }
  const exact = matchProfile(params);
  return exact ? { profile: exact, extraCents: 0, lines: [] } : undefined;
}

// The most people the profiles take together (undefined when a profile has an open range, or when extras let the group grow past them).
export function profileGuestLimit(pricing: PackagePricing): number | undefined {
  if (!hasAutomaticProfiles(pricing) || pricing.composition) return undefined;
  let limit = 0;
  for (const profile of pricing.profiles) {
    const { adults, children } = profile.match ?? {};
    if (adults === undefined || children === undefined) return undefined;
    limit = Math.max(limit, adults.max + children.max);
  }
  return limit;
}

function describeRange(params: { readonly range: CountRange | undefined; readonly noneKey: 'stay.rules.profileNoAdults' | 'stay.rules.profileNoChildren'; readonly countKey: 'stay.rules.profileAdults' | 'stay.rules.profileChildren'; readonly translate: BookingTranslate }): string {
  const { range, translate } = params;
  if (range === undefined) return '';
  if (range.max === 0) return translate(params.noneKey);
  const amount = range.min === range.max ? String(range.max) : `${range.min}–${range.max}`;
  return translate(params.countKey, { amount, max: range.max });
}

// "2 adultos · 1–2 crianças · com pet", in plain words for the panel and the bot.
export function describeProfileMatch(match: ProfileMatch, translate: BookingTranslate = translateBookingPortuguese): string {
  return [
    describeRange({ range: match.adults, noneKey: 'stay.rules.profileNoAdults', countKey: 'stay.rules.profileAdults', translate }),
    describeRange({ range: match.children, noneKey: 'stay.rules.profileNoChildren', countKey: 'stay.rules.profileChildren', translate }),
    match.requiresPet === true ? translate('stay.rules.profileWithPet') : '',
  ].filter(Boolean).join(' · ');
}

export const PROFILE_NO_MATCH_MESSAGE = 'Para essa composição, fale com a equipe';

const MINIMUM_RUN_LENGTH = 3;

// A run inside the Sunday-first week reads "segunda a quinta"; any other group is listed in calendar order starting Monday ("sex, sáb e dom").
export function describeWeekdays(weekdays: readonly number[], translate: BookingTranslate = translateBookingPortuguese): string {
  if (weekdays.length === 0 || weekdays.length === 7) return translate('stay.rules.everyDay');
  const longName = (weekday: number | undefined): string => weekdayLongName({ weekday: weekday ?? 0, translate });
  const sunday = [...weekdays].sort((left, right) => left - right);
  const isRun = sunday.every((day, index) => index === 0 || day === (sunday[index - 1] ?? -2) + 1);
  if (isRun && sunday.length >= MINIMUM_RUN_LENGTH) return translate('stay.rules.range', { from: longName(sunday[0]), to: longName(sunday.at(-1)) });
  const mondayFirst = [...weekdays].sort((left, right) => ((left + 6) % 7) - ((right + 6) % 7));
  if (mondayFirst.length === 1) return longName(mondayFirst[0]);
  if (mondayFirst.length === 2) return translate('stay.rules.listTwo', { first: longName(mondayFirst[0]), second: longName(mondayFirst[1]) });
  const names = mondayFirst.map((weekday) => weekdayShortName({ weekday, translate }));
  return translate('stay.rules.listMany', { head: names.slice(0, -1).join(translate('stay.rules.listSeparator')), last: names.at(-1) ?? '' });
}

// The reason a start date, a length or a group does not fit the package (Portuguese by default), or undefined.
export function findBookingViolation(params: {
  readonly rules: BookingRules; readonly kind: BookingKind; readonly checkIn: string; readonly guests: number; readonly packageName: string; readonly translate?: BookingTranslate;
}): string | undefined {
  const { rules, packageName } = params;
  const translate = params.translate ?? translateBookingPortuguese;
  if (!isStartAllowed(rules, params.checkIn)) {
    return translate(params.kind === 'lodging' ? 'stay.rules.startOnlyLodging' : 'stay.rules.startOnlyEvent', { packageName, weekdays: describeWeekdays(rules.startWeekdays, translate) });
  }
  if (rules.minGuests !== null && rules.allowsSmallerParty !== true && params.guests < rules.minGuests) return translate('stay.rules.minimumGuests', { packageName, minimumGuests: String(rules.minGuests) });
  return undefined;
}

function formatClock(params: { readonly time: string; readonly translate: BookingTranslate }): string {
  const [hours = '0', minutes = '00'] = params.time.split(':');
  return minutes === '00' ? params.translate('stay.rules.clockHour', { hours: String(Number(hours)) }) : params.translate('stay.rules.clockMinutes', { hours: String(Number(hours)), minutes });
}

function weekdayWithTime(params: { readonly weekday: number; readonly time: string | null | undefined; readonly translate: BookingTranslate }): string {
  const name = weekdayLongName(params);
  return params.time ? params.translate('stay.rules.withTime', { weekday: name, time: formatClock({ time: params.time, translate: params.translate }) }) : name;
}

// "Sexta 10h → domingo 18h" for a fixed weekend; "Entrada a partir das 14h · saída até 11h" otherwise; events: "Das 13h às 23h".
export function describeSchedule(params: { readonly rules: BookingRules; readonly kind: BookingKind; readonly translate?: BookingTranslate }): string {
  const { rules } = params;
  const translate = params.translate ?? translateBookingPortuguese;
  if (params.kind === 'event') {
    const window = rules.eventStartTime && rules.eventEndTime
      ? translate('stay.rules.eventWindow', { start: formatClock({ time: rules.eventStartTime, translate }), end: formatClock({ time: rules.eventEndTime, translate }) }) : '';
    const firstDay = rules.startWeekdays.length === 1 ? rules.startWeekdays[0] : undefined;
    if (rules.eventDays !== null && rules.eventDays > 1 && firstDay !== undefined) {
      const range = translate('stay.rules.range', { from: weekdayLongName({ weekday: firstDay, translate }), to: weekdayLongName({ weekday: (firstDay + rules.eventDays - 1) % 7, translate }) });
      return capitalize(window ? translate('stay.rules.eventRangeWithWindow', { range, window }) : range);
    }
    return capitalize(window);
  }
  const firstDay = rules.startWeekdays.length === 1 ? rules.startWeekdays[0] : undefined;
  if (rules.nights !== null && firstDay !== undefined) {
    const arrival = weekdayWithTime({ weekday: firstDay, time: rules.checkInTime, translate });
    const departure = weekdayWithTime({ weekday: (firstDay + rules.nights) % 7, time: rules.checkOutTime, translate });
    return capitalize(`${arrival} → ${departure}`);
  }
  const parts = [
    rules.checkInTime ? translate('stay.rules.checkInFrom', { time: formatClock({ time: rules.checkInTime, translate }) }) : '',
    rules.checkOutTime ? translate('stay.rules.checkOutUntil', { time: formatClock({ time: rules.checkOutTime, translate }) }) : '',
  ].filter(Boolean);
  return capitalize(parts.join(' · '));
}

const WEEKEND_START_WEEKDAY = 5;
const WEEKEND_NIGHTS = 2;

// "Fim de semana · sexta 10h a domingo 18h" for a stay that starts on Friday and lasts two nights; empty for any other shape.
export function describeWeekendStay(rules: BookingRules, translate: BookingTranslate = translateBookingPortuguese): string {
  if (rules.nights !== WEEKEND_NIGHTS || rules.startWeekdays.length !== 1 || rules.startWeekdays[0] !== WEEKEND_START_WEEKDAY) return '';
  const arrival = weekdayWithTime({ weekday: WEEKEND_START_WEEKDAY, time: rules.checkInTime, translate });
  const departure = weekdayWithTime({ weekday: (WEEKEND_START_WEEKDAY + WEEKEND_NIGHTS) % 7, time: rules.checkOutTime, translate });
  return translate('stay.rules.weekendStay', { arrival, departure });
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// Days that are charged: each night of a stay, each day of an event (inclusive).
export function chargedDays(params: { readonly kind: BookingKind; readonly checkIn: string; readonly checkOut: string | null }): string[] {
  const { kind, checkIn, checkOut } = params;
  const count = kind === 'lodging' ? Math.max(daysBetween(checkIn, checkOut ?? checkIn), 1) : daysBetween(checkIn, checkOut ?? checkIn) + 1;
  return Array.from({ length: count }, (_, index) => shiftIsoDate(checkIn, index));
}

// A stay price is for the package's own length: a longer or shorter one is charged pro rata per night.
function scaleToStay(params: {
  readonly kind: BookingKind; readonly checkIn: string; readonly checkOut: string | null; readonly baseNights?: number | null | undefined;
  readonly stayCents: number; readonly optionKey: string; readonly optionLabel: string;
}): PriceEstimate {
  const nights = chargedDays(params).length;
  const isProRata = params.kind === 'lodging' && params.baseNights !== undefined && params.baseNights !== null && params.baseNights > 0 && nights !== params.baseNights;
  const totalCents = isProRata ? Math.round((params.stayCents * nights) / (params.baseNights ?? 1)) : params.stayCents;
  return { totalCents, optionKey: params.optionKey, optionLabel: params.optionLabel, extraCents: 0 };
}

export type PriceEstimate = { readonly totalCents: number; readonly optionKey: string | null; readonly optionLabel: string | null; readonly extraCents: number; readonly lines?: readonly PriceLine[] | undefined };

// Estimate at request time (the team confirms the final value): profile = price of the stay; weekday = sum of the
// day/night prices. A single price is not estimated: it may be per night or per stay, so it stays "a partir de".
// `baseNights` = the package's own fixed length: a profile price is for that stay, so a longer one (a season that lets the
// guest arrive on Wednesday) is charged pro rata per night.
export function estimatePrice(params: {
  readonly pricing: PackagePricing; readonly kind: BookingKind;
  readonly checkIn: string; readonly checkOut: string | null; readonly optionKey?: string | null | undefined; readonly baseNights?: number | null | undefined;
  // Who comes and whether a pet does: priced by `pricing.composition` when the package has it.
  readonly party?: PartyComposition | undefined;
  readonly translate?: BookingTranslate | undefined;
  // The package's own price (catalog). A lodging with a single price and a fixed length (`baseNights`) is priced by it: the price is for that length, pro rata per night for another.
  readonly basePriceCents?: number | null | undefined;
}): PriceEstimate | undefined {
  const { pricing } = params;
  if (pricing.composition) {
    const quote = params.party ? quoteProfile({ pricing, party: params.party, ...(params.translate ? { translate: params.translate } : {}) }) : undefined;
    if (!quote) return undefined;
    return { ...scaleToStay({ ...params, stayCents: quote.profile.priceCents, optionKey: quote.profile.key, optionLabel: quote.profile.label }), lines: quote.lines };
  }
  if (pricing.mode === PRICING_MODE.PROFILE) {
    const profile = pricing.profiles.find((candidate) => candidate.key === params.optionKey);
    if (!profile) return undefined;
    return scaleToStay({ ...params, stayCents: profile.priceCents, optionKey: profile.key, optionLabel: profile.label });
  }
  if (pricing.mode === PRICING_MODE.WEEKDAY) {
    let total = 0;
    for (const day of chargedDays(params)) {
      const band = pricing.weekdayPrices.find((candidate) => candidate.weekdays.includes(weekdayOfIso(day)));
      if (!band) return undefined;
      total += band.priceCents;
    }
    return { totalCents: total, optionKey: null, optionLabel: null, extraCents: 0 };
  }
  const { basePriceCents, baseNights } = params;
  if (params.kind === 'lodging' && basePriceCents != null && basePriceCents > 0 && baseNights != null && baseNights > 0) {
    const nights = chargedDays(params).length;
    return { totalCents: nights === baseNights ? basePriceCents : Math.round((basePriceCents * nights) / baseNights), optionKey: null, optionLabel: null, extraCents: 0 };
  }
  return undefined;
}

// The lowest price a guest can pay ("a partir de"); null = on request.
export function lowestPriceCents(params: { readonly pricing: PackagePricing; readonly basePriceCents: number | null }): number | null {
  const { pricing } = params;
  const candidates = pricing.composition ? [pricing.composition.baseCents]
    : pricing.mode === PRICING_MODE.PROFILE ? pricing.profiles.map((profile) => profile.priceCents)
    : pricing.mode === PRICING_MODE.WEEKDAY ? pricing.weekdayPrices.map((band) => band.priceCents) : [];
  if (candidates.length === 0) return params.basePriceCents;
  return Math.min(...candidates);
}

export function hasPriceVariants(details: PackageDetails): boolean {
  return details.pricing.mode !== PRICING_MODE.FIXED;
}
