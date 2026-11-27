// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Pure (no imports): the API, the panel and the site share this file.
export const BABY_MAXIMUM_AGE = 2;
export const MAXIMUM_BABY_MONTHS = 11;

// A child aged 0-2 is a baby: derived, never asked.
export function isBabyAge(age: number): boolean {
  return age <= BABY_MAXIMUM_AGE;
}

export function describeChildAge(params: { readonly age: number; readonly months?: number | null | undefined }): string {
  const { age, months } = params;
  if (age === 0) return months ? `${months} ${months === 1 ? 'mês' : 'meses'}` : 'menos de 1 ano';
  return age === 1 ? '1 ano' : `${age} anos`;
}

function joinList(parts: readonly string[]): string {
  return parts.length <= 1 ? (parts[0] ?? '') : `${parts.slice(0, -1).join(', ')} e ${parts[parts.length - 1]}`;
}

// "6 anos", "6 e 9 anos", "8 meses e 1 ano"
export function describeAgeList(ages: readonly number[], months: readonly (number | null | undefined)[] = []): string {
  if (ages.length > 1 && ages.every((age) => age >= 2)) return `${joinList(ages.map(String))} anos`;
  return joinList(ages.map((age, index) => describeChildAge({ age, months: months[index] })));
}

export type DescribePartyParams = {
  readonly adults: number;
  readonly children: number;
  readonly childrenAges: readonly number[];
  readonly childrenMonths?: readonly (number | null)[] | undefined;
  readonly cribsNeeded?: number | undefined;
};

function describeCribs(params: { readonly babies: number; readonly cribsNeeded: number }): string {
  if (params.cribsNeeded === 0) return 'berço: não';
  return params.babies === 1 ? 'berço: sim' : `berços: ${params.cribsNeeded}`;
}

// "2 adultos · 1 criança (6 anos) · 1 bebê (8 meses) · berço: sim"
export function describeParty(params: DescribePartyParams): string {
  const adultsText = `${params.adults} ${params.adults === 1 ? 'adulto' : 'adultos'}`;
  if (params.children === 0) return adultsText;
  const entries = params.childrenAges.map((age, index) => ({ age, months: params.childrenMonths?.[index] ?? null }));
  const babies = entries.filter((entry) => isBabyAge(entry.age));
  const olderChildren = entries.filter((entry) => !isBabyAge(entry.age));
  const olderCount = params.children - babies.length;
  const parts = [adultsText];
  if (olderCount > 0) {
    const ages = olderChildren.length === 0 ? '' : ` (${describeAgeList(olderChildren.map((entry) => entry.age))})`;
    parts.push(`${olderCount} ${olderCount === 1 ? 'criança' : 'crianças'}${ages}`);
  }
  if (babies.length > 0) {
    parts.push(`${babies.length} ${babies.length === 1 ? 'bebê' : 'bebês'} (${describeAgeList(babies.map((entry) => entry.age), babies.map((entry) => entry.months))})`);
    parts.push(describeCribs({ babies: babies.length, cribsNeeded: params.cribsNeeded ?? 0 }));
  }
  return parts.join(' · ');
}
