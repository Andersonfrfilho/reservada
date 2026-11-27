// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export const MAXIMUM_CHILD_AGE = 17;
export const MAXIMUM_ADULTS = 100;
export const MAXIMUM_CHILDREN = 50;

// Who comes: adults, children and one age per child ('' = not told yet). The booker is one of the adults.
export type PartyDraft = { readonly adults: number; readonly children: number; readonly ages: readonly string[] };

export type PartyLimits = { readonly minimum?: number | undefined; readonly maximum?: number | undefined };

export type PartyErrors = { readonly total?: string; readonly ages?: string };

export const DEFAULT_PARTY: PartyDraft = { adults: 2, children: 0, ages: [] };

export function partyFromTotal(total: number): PartyDraft {
  return { adults: Math.max(1, Math.floor(total)), children: 0, ages: [] };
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
  return { ...params.party, children, ages };
}

export function withAge(params: { readonly party: PartyDraft; readonly index: number; readonly age: string }): PartyDraft {
  return { ...params.party, ages: params.party.ages.map((current, index) => (index === params.index ? params.age : current)) };
}

function isAgeValid(raw: string): boolean {
  const age = Number(raw);
  return raw.trim() !== '' && Number.isInteger(age) && age >= 0 && age <= MAXIMUM_CHILD_AGE;
}

export function validateParty(params: { readonly party: PartyDraft; readonly limits?: PartyLimits }): PartyErrors {
  const { party } = params;
  const errors: { -readonly [Key in keyof PartyErrors]: string } = {};
  const total = partyTotal(party);
  const { minimum, maximum } = params.limits ?? {};
  if (minimum !== undefined && total < minimum) errors.total = `Este pacote pede ao menos ${minimum} ${minimum === 1 ? 'pessoa' : 'pessoas'}.`;
  if (maximum !== undefined && maximum > 0 && total > maximum) errors.total = `Este pacote comporta até ${maximum} pessoas.`;
  if (party.ages.length !== party.children || !party.ages.every(isAgeValid)) errors.ages = 'Informe a idade de cada criança.';
  return errors;
}

export function ageLabel(raw: string): string {
  const age = Number(raw);
  if (raw.trim() === '') return 'idade não informada';
  return age === 0 ? 'menos de 1 ano' : age === 1 ? '1 ano' : `${age} anos`;
}

function describeAgeList(ages: readonly string[]): string {
  const [only] = ages;
  if (ages.length === 1 && only !== undefined) return Number(only) === 0 ? 'menos de 1 ano' : Number(only) === 1 ? '1 ano' : `${only} anos`;
  const parts = ages.map((age) => (Number(age) === 0 ? 'menos de 1' : age));
  return `${parts.slice(0, -1).join(', ')} e ${parts[parts.length - 1]} anos`;
}

// "2 adultos · 1 criança (6 anos)", "1 adulto · 2 crianças (6 e 9 anos)"
export function describePartyDraft(party: PartyDraft): string {
  const adults = `${party.adults} ${party.adults === 1 ? 'adulto' : 'adultos'}`;
  if (party.children === 0) return adults;
  const ages = party.ages.filter((age) => age.trim() !== '');
  return `${adults} · ${party.children} ${party.children === 1 ? 'criança' : 'crianças'}${ages.length === 0 ? '' : ` (${describeAgeList(ages)})`}`;
}

export function toPartyBody(party: PartyDraft): { readonly adults: number; readonly children: number; readonly childrenAges: number[] } {
  return { adults: party.adults, children: party.children, childrenAges: party.ages.map(Number) };
}

export function partyFromReservation(params: { readonly adults: number; readonly children: number; readonly childrenAges: readonly number[] }): PartyDraft {
  return { adults: params.adults, children: params.children, ages: params.childrenAges.map(String) };
}

// What the page already knows (counts from the availability search, or a total from a card); children start with no age.
export function initialPartyOf(request: { readonly guests?: number | undefined; readonly adults?: number | undefined; readonly children?: number | undefined }): PartyDraft {
  if (request.adults === undefined) return partyFromTotal(request.guests ?? DEFAULT_PARTY.adults);
  return withChildren({ party: { adults: Math.max(1, request.adults), children: 0, ages: [] }, children: request.children ?? 0 });
}

const EVENT_DEFAULT_GUESTS = 10;

// The steppers start near a typical event, not at the full capacity of the package (which would be hundreds of clicks away).
export function eventDefaultGuests(capacity: number): number {
  return capacity > 0 ? Math.min(capacity, EVENT_DEFAULT_GUESTS) : EVENT_DEFAULT_GUESTS;
}
