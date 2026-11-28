// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Pure (imports only sibling pure files): the API, the panel and the site share it. "If the guest looks like X, suggest Y" rules and their matcher.
import { ageOn, birthdayTiming } from './birthday';
import { isBabyAge } from './partyAges';
import type { Gender, OccasionKind } from './welcomeOptions';
import { ZODIAC_LABEL, zodiacSignOf, type ZodiacSign } from './zodiac';

export const SUGGESTION_ACTION = { ADDON: 'addon', COUPON: 'coupon', NOTE: 'note' } as const;
export type SuggestionAction = (typeof SUGGESTION_ACTION)[keyof typeof SUGGESTION_ACTION];
export const SUGGESTION_ACTIONS = [SUGGESTION_ACTION.ADDON, SUGGESTION_ACTION.COUPON, SUGGESTION_ACTION.NOTE] as const;

export const PARTY_SHAPE = { COUPLE: 'couple', GROUP: 'group', WITH_CHILDREN: 'with_children', WITH_BABY: 'with_baby' } as const;
export type PartyShape = (typeof PARTY_SHAPE)[keyof typeof PARTY_SHAPE];
export const PARTY_SHAPES = [PARTY_SHAPE.COUPLE, PARTY_SHAPE.GROUP, PARTY_SHAPE.WITH_CHILDREN, PARTY_SHAPE.WITH_BABY] as const;
export const PARTY_SHAPE_LABEL: Readonly<Record<PartyShape, string>> = { couple: 'Casal', group: 'Grupo', with_children: 'Com crianças', with_baby: 'Com bebê' };

export const AGE_SUBJECT = { BOOKER: 'booker', ANY_COMPANION: 'any_companion' } as const;
export type AgeSubject = (typeof AGE_SUBJECT)[keyof typeof AGE_SUBJECT];

export const SUGGESTION_KINDS = ['lodging', 'event', 'restaurant'] as const;
export type SuggestionReservationKind = (typeof SUGGESTION_KINDS)[number];
export const SUGGESTION_KIND_LABEL: Readonly<Record<SuggestionReservationKind, string>> = { lodging: 'Hospedagem', event: 'Evento', restaurant: 'Restaurante' };

export const GROUP_MINIMUM_ADULTS = 3;
export const MAXIMUM_SUGGESTION_NOTE = 300;
export const MAXIMUM_SUGGESTION_NAME = 120;

// Every condition is optional and they are ANDed; the lists inside one condition are ORed. No condition at all = matches every reservation.
export type SuggestionConditions = {
  readonly age?: { readonly subject: AgeSubject; readonly min?: number | undefined; readonly max?: number | undefined } | undefined;
  readonly birthdayDuringStay?: boolean | undefined;
  readonly signs?: readonly ZodiacSign[] | undefined;
  readonly occasionKinds?: readonly OccasionKind[] | undefined;
  readonly genders?: readonly Gender[] | undefined;
  readonly partyShapes?: readonly PartyShape[] | undefined;
  readonly kinds?: readonly SuggestionReservationKind[] | undefined;
  readonly packageIds?: readonly string[] | undefined;
  // 1-12, the month of the check-in.
  readonly months?: readonly number[] | undefined;
};

export type SuggestionRule = {
  readonly id: string;
  readonly name: string;
  readonly conditions: SuggestionConditions;
  readonly actionKind: SuggestionAction;
  // Add-on product id, or coupon campaign id; null for a note.
  readonly actionRef: string | null;
  readonly note: string;
  readonly showToGuest: boolean;
  readonly priority: number;
  readonly isActive: boolean;
};

export type SuggestionPerson = { readonly birthDate: string | null; readonly gender: Gender | null };

export type SuggestionProfile = {
  readonly kind: SuggestionReservationKind;
  readonly packageId: string | null;
  readonly checkIn: string;
  readonly checkOut: string | null;
  readonly adults: number;
  readonly children: number;
  readonly childrenAges: readonly number[];
  readonly occasionKind: OccasionKind | null;
  readonly booker: SuggestionPerson;
  readonly companions: readonly SuggestionPerson[];
};

export type RuleMatch = { readonly matched: boolean; readonly reasons: readonly string[] };

const NO_MATCH: RuleMatch = { matched: false, reasons: [] };

export function partyShapesOf(profile: Pick<SuggestionProfile, 'adults' | 'children' | 'childrenAges'>): readonly PartyShape[] {
  const shapes: PartyShape[] = [];
  if (profile.adults === 2 && profile.children === 0) shapes.push(PARTY_SHAPE.COUPLE);
  if (profile.adults >= GROUP_MINIMUM_ADULTS) shapes.push(PARTY_SHAPE.GROUP);
  if (profile.children > 0) shapes.push(PARTY_SHAPE.WITH_CHILDREN);
  if (profile.childrenAges.some(isBabyAge)) shapes.push(PARTY_SHAPE.WITH_BABY);
  return shapes;
}

export function isRuleConditionsEmpty(conditions: SuggestionConditions): boolean {
  return countConditions(conditions) === 0;
}

export function countConditions(conditions: SuggestionConditions): number {
  const lists = [conditions.signs, conditions.occasionKinds, conditions.genders, conditions.partyShapes, conditions.kinds, conditions.packageIds, conditions.months];
  const hasAge = conditions.age !== undefined && (conditions.age.min !== undefined || conditions.age.max !== undefined);
  return lists.filter((list) => list !== undefined && list.length > 0).length + (hasAge ? 1 : 0) + (conditions.birthdayDuringStay ? 1 : 0);
}

function isWithin(value: number, range: { readonly min?: number | undefined; readonly max?: number | undefined }): boolean {
  return (range.min === undefined || value >= range.min) && (range.max === undefined || value <= range.max);
}

function describeAge(age: number, subject: AgeSubject): string {
  return subject === AGE_SUBJECT.BOOKER ? `${age} anos` : `acompanhante de ${age} anos`;
}

function matchAge(conditions: SuggestionConditions, profile: SuggestionProfile): string | undefined | false {
  const { age } = conditions;
  if (!age || (age.min === undefined && age.max === undefined)) return undefined;
  const people = age.subject === AGE_SUBJECT.BOOKER ? [profile.booker] : profile.companions;
  for (const person of people) {
    const years = person.birthDate ? ageOn(person.birthDate, profile.checkIn) : undefined;
    if (years !== undefined && isWithin(years, age)) return describeAge(years, age.subject);
  }
  return false;
}

function matchBirthday(conditions: SuggestionConditions, profile: SuggestionProfile): string | undefined | false {
  if (!conditions.birthdayDuringStay) return undefined;
  const people = [profile.booker, ...profile.companions];
  const isDuring = people.some((person) => birthdayTiming({ birthDate: person.birthDate, checkIn: profile.checkIn, checkOut: profile.checkOut })?.kind === 'during');
  return isDuring ? 'aniversário na estadia' : false;
}

function matchSign(conditions: SuggestionConditions, profile: SuggestionProfile): string | undefined | false {
  if (!conditions.signs || conditions.signs.length === 0) return undefined;
  for (const person of [profile.booker, ...profile.companions]) {
    const sign = zodiacSignOf(person.birthDate);
    if (sign && conditions.signs.includes(sign)) return `signo de ${ZODIAC_LABEL[sign]}`;
  }
  return false;
}

function matchGender(conditions: SuggestionConditions, profile: SuggestionProfile): string | undefined | false {
  if (!conditions.genders || conditions.genders.length === 0) return undefined;
  const { gender } = profile.booker;
  return gender !== null && conditions.genders.includes(gender) ? 'gênero informado' : false;
}

function matchShape(conditions: SuggestionConditions, profile: SuggestionProfile): string | undefined | false {
  if (!conditions.partyShapes || conditions.partyShapes.length === 0) return undefined;
  const found = partyShapesOf(profile).find((shape) => conditions.partyShapes?.includes(shape));
  return found ? PARTY_SHAPE_LABEL[found].toLowerCase() : false;
}

function matchOccasion(conditions: SuggestionConditions, profile: SuggestionProfile): string | undefined | false {
  if (!conditions.occasionKinds || conditions.occasionKinds.length === 0) return undefined;
  return profile.occasionKind !== null && conditions.occasionKinds.includes(profile.occasionKind) ? 'ocasião informada' : false;
}

function matchKind(conditions: SuggestionConditions, profile: SuggestionProfile): string | undefined | false {
  if (!conditions.kinds || conditions.kinds.length === 0) return undefined;
  return conditions.kinds.includes(profile.kind) ? SUGGESTION_KIND_LABEL[profile.kind].toLowerCase() : false;
}

function matchPackage(conditions: SuggestionConditions, profile: SuggestionProfile): string | undefined | false {
  if (!conditions.packageIds || conditions.packageIds.length === 0) return undefined;
  return profile.packageId !== null && conditions.packageIds.includes(profile.packageId) ? 'pacote escolhido' : false;
}

function matchMonth(conditions: SuggestionConditions, profile: SuggestionProfile): string | undefined | false {
  if (!conditions.months || conditions.months.length === 0) return undefined;
  const month = Number(profile.checkIn.slice(5, 7));
  return conditions.months.includes(month) ? 'época do ano' : false;
}

const CHECKS = [matchAge, matchBirthday, matchSign, matchOccasion, matchGender, matchShape, matchKind, matchPackage, matchMonth] as const;

// The reasons are for the staff only (a sign or an age never goes to the guest): one short phrase per condition that was set and held.
export function matchSuggestionRule(rule: Pick<SuggestionRule, 'conditions'>, profile: SuggestionProfile): RuleMatch {
  const reasons: string[] = [];
  for (const check of CHECKS) {
    const result = check(rule.conditions, profile);
    if (result === false) return NO_MATCH;
    if (result !== undefined) reasons.push(result);
  }
  return { matched: true, reasons };
}

export type MatchedSuggestion = { readonly rule: SuggestionRule; readonly reasons: readonly string[] };

// Active rules only, lowest priority number first (ties by name); `onlyGuestVisible` keeps what the owner allowed the guest to see.
export function matchSuggestionRules(params: { readonly rules: readonly SuggestionRule[]; readonly profile: SuggestionProfile; readonly onlyGuestVisible?: boolean }): MatchedSuggestion[] {
  return params.rules
    .filter((rule) => rule.isActive && (!params.onlyGuestVisible || rule.showToGuest))
    .sort((left, right) => left.priority - right.priority || left.name.localeCompare(right.name, 'pt-BR'))
    .flatMap((rule) => {
      const result = matchSuggestionRule(rule, params.profile);
      return result.matched ? [{ rule, reasons: result.reasons }] : [];
    });
}

// "booker 30–40 anos · aniversário na estadia · casal": the one-line summary of a rule's conditions for the list.
export function describeConditions(conditions: SuggestionConditions): string {
  const parts: string[] = [];
  const { age } = conditions;
  if (age && (age.min !== undefined || age.max !== undefined)) {
    const range = age.min !== undefined && age.max !== undefined ? `${age.min} a ${age.max} anos` : age.min !== undefined ? `${age.min}+ anos` : `até ${age.max} anos`;
    parts.push(age.subject === AGE_SUBJECT.BOOKER ? range : `algum acompanhante com ${range}`);
  }
  if (conditions.birthdayDuringStay) parts.push('aniversário na estadia');
  if (conditions.signs?.length) parts.push(conditions.signs.map((sign) => ZODIAC_LABEL[sign]).join(', '));
  if (conditions.partyShapes?.length) parts.push(conditions.partyShapes.map((shape) => PARTY_SHAPE_LABEL[shape].toLowerCase()).join(' ou '));
  if (conditions.kinds?.length) parts.push(conditions.kinds.map((kind) => SUGGESTION_KIND_LABEL[kind].toLowerCase()).join(' ou '));
  if (conditions.months?.length) parts.push(`meses: ${[...conditions.months].sort((left, right) => left - right).join(', ')}`);
  if (conditions.genders?.length) parts.push('gênero informado');
  if (conditions.occasionKinds?.length) parts.push('ocasião');
  if (conditions.packageIds?.length) parts.push(`${conditions.packageIds.length} pacote(s)`);
  return parts.length === 0 ? 'Qualquer reserva' : parts.join(' · ');
}
