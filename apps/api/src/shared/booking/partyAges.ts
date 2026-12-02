// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Pure (imports only the booking text): the API, the panel and the site share this file.
import { translateBookingPortuguese, type BookingTranslate } from './bookingText';

export const BABY_MAXIMUM_AGE = 2;
export const MAXIMUM_BABY_MONTHS = 11;

// A child aged 0-2 is a baby: derived, never asked.
export function isBabyAge(age: number): boolean {
  return age <= BABY_MAXIMUM_AGE;
}

export function describeChildAge(params: { readonly age: number; readonly months?: number | null | undefined; readonly translate?: BookingTranslate }): string {
  const { age, months } = params;
  const translate = params.translate ?? translateBookingPortuguese;
  if (age === 0) return months ? translate('stay.form.ageMonths', { months }) : translate('stay.form.ageUnderOne');
  return translate('stay.form.ageYears', { age });
}

function joinList(params: { readonly parts: readonly string[]; readonly translate: BookingTranslate }): string {
  const { parts, translate } = params;
  return parts.length <= 1 ? (parts[0] ?? '') : translate('stay.form.listMany', { head: parts.slice(0, -1).join(', '), last: parts[parts.length - 1] ?? '' });
}

// "6 anos", "6 e 9 anos", "8 meses e 1 ano"
export function describeAgeList(ages: readonly number[], months: readonly (number | null | undefined)[] = [], translate: BookingTranslate = translateBookingPortuguese): string {
  if (ages.length > 1 && ages.every((age) => age >= 2)) return translate('stay.form.ageListYears', { ages: joinList({ parts: ages.map(String), translate }) });
  return joinList({ parts: ages.map((age, index) => describeChildAge({ age, months: months[index], translate })), translate });
}

export type DescribePartyParams = {
  readonly adults: number;
  readonly children: number;
  readonly childrenAges: readonly number[];
  readonly childrenMonths?: readonly (number | null)[] | undefined;
  readonly cribsNeeded?: number | undefined;
  readonly translate?: BookingTranslate;
};

function describeCribs(params: { readonly babies: number; readonly cribsNeeded: number; readonly translate: BookingTranslate }): string {
  if (params.cribsNeeded === 0) return params.translate('stay.form.cribNo');
  return params.babies === 1 ? params.translate('stay.form.cribYes') : params.translate('stay.form.cribCount', { count: params.cribsNeeded });
}

// "2 adultos · 1 criança (6 anos) · 1 bebê (8 meses) · berço: sim"
export function describeParty(params: DescribePartyParams): string {
  const translate = params.translate ?? translateBookingPortuguese;
  const adultsText = translate('stay.form.partyAdults', { count: params.adults });
  if (params.children === 0) return adultsText;
  const entries = params.childrenAges.map((age, index) => ({ age, months: params.childrenMonths?.[index] ?? null }));
  const babies = entries.filter((entry) => isBabyAge(entry.age));
  const olderChildren = entries.filter((entry) => !isBabyAge(entry.age));
  const olderCount = params.children - babies.length;
  const parts = [adultsText];
  if (olderCount > 0) {
    const ages = olderChildren.length === 0 ? '' : translate('stay.form.partyAgesParentheses', { ages: describeAgeList(olderChildren.map((entry) => entry.age), [], translate) });
    parts.push(translate('stay.form.partyChildren', { count: olderCount, ages }));
  }
  if (babies.length > 0) {
    parts.push(translate('stay.form.partyBabies', { count: babies.length, ages: describeAgeList(babies.map((entry) => entry.age), babies.map((entry) => entry.months), translate) }));
    parts.push(describeCribs({ babies: babies.length, cribsNeeded: params.cribsNeeded ?? 0, translate }));
  }
  return parts.join(' · ');
}
