// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { translateBookingPortuguese, type BookingTranslate } from './bookingText';
import { BABY_MAXIMUM_AGE, describeChildAge, describeParty, isBabyAge, MAXIMUM_BABY_MONTHS } from './partyAges';

export const MAXIMUM_CHILD_AGE = 17;
export const MAXIMUM_ADULTS = 100;
export const MAXIMUM_CHILDREN = 50;

// Who comes: adults, children and one age per child ('' = not told yet). The booker is one of the adults.
// `months` (parallel to `ages`, '' = not told) only counts for a child under 1 year; `cribs` (parallel) only for a baby (0-2).
export type PartyDraft = { readonly adults: number; readonly children: number; readonly ages: readonly string[]; readonly months: readonly string[]; readonly cribs: readonly boolean[] };

export type PartyLimits = { readonly minimum?: number | undefined; readonly maximum?: number | undefined };

export type PartyErrors = { readonly total?: string; readonly ages?: string };

export const DEFAULT_PARTY: PartyDraft = { adults: 2, children: 0, ages: [], months: [], cribs: [] };

export function partyFromTotal(total: number): PartyDraft {
  return { ...DEFAULT_PARTY, adults: Math.max(1, Math.floor(total)) };
}

export function partyTotal(party: PartyDraft): number {
  return party.adults + party.children;
}

export function withAdults(params: { readonly party: PartyDraft; readonly adults: number }): PartyDraft {
  return { ...params.party, adults: Math.min(MAXIMUM_ADULTS, Math.max(1, params.adults)) };
}

// Growing adds children with no age yet; shrinking drops the last ones, so the ages already told stay with their child.
export function withChildren(params: { readonly party: PartyDraft; readonly children: number }): PartyDraft {
  const children = Math.min(MAXIMUM_CHILDREN, Math.max(0, params.children));
  const ages = Array.from({ length: children }, (_unused, index) => params.party.ages[index] ?? '');
  const months = Array.from({ length: children }, (_unused, index) => params.party.months[index] ?? '');
  const cribs = Array.from({ length: children }, (_unused, index) => params.party.cribs[index] ?? false);
  return { ...params.party, children, ages, months, cribs };
}

function replaceAt<TValue>(list: readonly TValue[], target: number, value: TValue): TValue[] {
  return list.map((current, index) => (index === target ? value : current));
}

// A new age drops what only fits the old one: months need "under 1 year" and a crib needs a baby.
export function withAge(params: { readonly party: PartyDraft; readonly index: number; readonly age: string }): PartyDraft {
  const { party, index, age } = params;
  const isBaby = age.trim() !== '' && isBabyAge(Number(age));
  return {
    ...party, ages: replaceAt(party.ages, index, age),
    months: age === '0' ? party.months : replaceAt(party.months, index, ''),
    cribs: isBaby ? party.cribs : replaceAt(party.cribs, index, false),
  };
}

export function withMonths(params: { readonly party: PartyDraft; readonly index: number; readonly months: string }): PartyDraft {
  return { ...params.party, months: replaceAt(params.party.months, params.index, params.months) };
}

export function withCrib(params: { readonly party: PartyDraft; readonly index: number; readonly isNeeded: boolean }): PartyDraft {
  return { ...params.party, cribs: replaceAt(params.party.cribs, params.index, params.isNeeded) };
}

export function isBabyAt(params: { readonly party: PartyDraft; readonly index: number }): boolean {
  const age = params.party.ages[params.index] ?? '';
  return age.trim() !== '' && isBabyAge(Number(age));
}

export function babiesOf(party: PartyDraft): number {
  return party.ages.filter((_age, index) => isBabyAt({ party, index })).length;
}

// One age per child, as numbers; undefined while any child's age is not told (or not valid) yet.
export function childrenAgesOf(party: PartyDraft): number[] | undefined {
  const ages = party.ages.map((age) => (age.trim() === '' ? Number.NaN : Number(age)));
  return ages.every((age) => Number.isInteger(age) && age >= 0 && age <= MAXIMUM_CHILD_AGE) ? ages : undefined;
}

export function cribsOf(party: PartyDraft): number {
  return party.cribs.filter((isNeeded, index) => isNeeded && isBabyAt({ party, index })).length;
}

export const MONTHS_OPTIONS = Array.from({ length: MAXIMUM_BABY_MONTHS }, (_unused, index) => String(index + 1));

function isAgeValid(raw: string): boolean {
  const age = Number(raw);
  return raw.trim() !== '' && Number.isInteger(age) && age >= 0 && age <= MAXIMUM_CHILD_AGE;
}

export function validateParty(params: { readonly party: PartyDraft; readonly limits?: PartyLimits; readonly translate?: BookingTranslate }): PartyErrors {
  const { party } = params;
  const translate = params.translate ?? translateBookingPortuguese;
  const errors: { -readonly [Key in keyof PartyErrors]: string } = {};
  const total = partyTotal(party);
  const { minimum, maximum } = params.limits ?? {};
  if (minimum !== undefined && total < minimum) errors.total = translate('stay.form.partyMinimum', { minimum });
  if (maximum !== undefined && maximum > 0 && total > maximum) errors.total = translate('stay.form.partyMaximum', { maximum });
  if (party.ages.length !== party.children || !party.ages.every(isAgeValid)) errors.ages = translate('stay.form.partyAgesRequired');
  return errors;
}

export function ageLabel(raw: string, months = '', translate: BookingTranslate = translateBookingPortuguese): string {
  if (raw.trim() === '') return translate('stay.form.ageNotTold');
  return describeChildAge({ age: Number(raw), months: months === '' ? null : Number(months), translate });
}

export { isBabyAge, BABY_MAXIMUM_AGE, describeChildAge };

// "2 adultos · 1 criança (6 anos) · 1 bebê (8 meses) · berço: sim"
export function describePartyDraft(party: PartyDraft, translate: BookingTranslate = translateBookingPortuguese): string {
  const told = party.ages.map((age, index) => ({ age, index })).filter((entry) => entry.age.trim() !== '');
  return describeParty({
    adults: party.adults, children: party.children, childrenAges: told.map((entry) => Number(entry.age)),
    childrenMonths: told.map((entry) => (party.months[entry.index] ? Number(party.months[entry.index]) : null)), cribsNeeded: cribsOf(party), translate,
  });
}

export function toPartyBody(party: PartyDraft): {
  readonly adults: number; readonly children: number; readonly childrenAges: number[]; readonly childrenMonths: (number | null)[]; readonly cribsNeeded: number;
} {
  const ages = party.ages.map(Number);
  return {
    adults: party.adults, children: party.children, childrenAges: ages,
    childrenMonths: ages.map((age, index) => (age === 0 && party.months[index] ? Number(party.months[index]) : null)), cribsNeeded: cribsOf(party),
  };
}

export function partyFromReservation(params: {
  readonly adults: number; readonly children: number; readonly childrenAges: readonly number[];
  readonly childrenMonths?: readonly (number | null)[] | undefined; readonly cribsNeeded?: number | undefined;
}): PartyDraft {
  const isBabyFlags = params.childrenAges.map((age) => isBabyAge(age));
  let remainingCribs = params.cribsNeeded ?? 0;
  const cribs = isBabyFlags.map((isBaby) => {
    if (!isBaby || remainingCribs <= 0) return false;
    remainingCribs -= 1;
    return true;
  });
  return {
    adults: params.adults, children: params.children, ages: params.childrenAges.map(String),
    months: params.childrenAges.map((_age, index) => String(params.childrenMonths?.[index] ?? '').replace(/^0$/, '')), cribs,
  };
}

// What the page already knows (counts from the availability search, or a total from a card); children start with no age.
export function initialPartyOf(request: { readonly guests?: number | undefined; readonly adults?: number | undefined; readonly children?: number | undefined }): PartyDraft {
  if (request.adults === undefined) return partyFromTotal(request.guests ?? DEFAULT_PARTY.adults);
  return withChildren({ party: { ...DEFAULT_PARTY, adults: Math.max(1, request.adults) }, children: request.children ?? 0 });
}

const EVENT_DEFAULT_GUESTS = 10;

// The steppers start near a typical event, not at the full capacity of the package (which would be hundreds of clicks away).
export function eventDefaultGuests(capacity: number): number {
  return capacity > 0 ? Math.min(capacity, EVENT_DEFAULT_GUESTS) : EVENT_DEFAULT_GUESTS;
}
