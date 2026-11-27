// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { ValidationError } from '@/shared/errors/AppError';

import { isBabyAge, MAXIMUM_BABY_MONTHS } from './partyAges';

export const MAXIMUM_CHILD_AGE = 17;
export const MAXIMUM_PARTY_SIZE = 1000;
// Child companion slots are stored after every possible adult slot, so changing the adult count never moves a child.
export const CHILD_SLOT_OFFSET = 1000;

export { BABY_MAXIMUM_AGE, MAXIMUM_BABY_MONTHS, isBabyAge, describeChildAge, describeAgeList, describeParty, type DescribePartyParams } from './partyAges';

export type PartyInput = {
  readonly guests?: number | undefined;
  readonly adults?: number | undefined;
  readonly children?: number | undefined;
  readonly childrenAges?: readonly number[] | undefined;
  // Parallel to childrenAges: months (1-11) of a child under 1 year, null when not told or not under 1 year.
  readonly childrenMonths?: readonly (number | null)[] | undefined;
  readonly cribsNeeded?: number | undefined;
};

export type Party = {
  readonly adults: number;
  readonly children: number;
  readonly childrenAges: readonly number[];
  readonly childrenMonths: readonly (number | null)[];
  readonly babies: number;
  readonly cribsNeeded: number;
  readonly guests: number;
};

const AGE_MESSAGE = 'Informe a idade de cada criança (0 a 17 anos)';

export function countBabies(childrenAges: readonly number[]): number {
  return childrenAges.filter(isBabyAge).length;
}

function resolveMonths(params: { readonly childrenAges: readonly number[]; readonly childrenMonths: readonly (number | null)[] | undefined }): (number | null)[] {
  const { childrenAges, childrenMonths } = params;
  if (childrenMonths === undefined) return childrenAges.map(() => null);
  const isValid = childrenMonths.length === childrenAges.length && childrenMonths.every((months, index) => (
    months === null || (Number.isInteger(months) && months >= 1 && months <= MAXIMUM_BABY_MONTHS && childrenAges[index] === 0)
  ));
  if (!isValid) throw new ValidationError('Meses inválidos: só para criança com menos de 1 ano (1 a 11 meses)', { field: 'childrenMonths' });
  return [...childrenMonths];
}

// Adults + children is the truth; a request that only knows the total ("guests") is a group of adults.
export function resolveParty(input: PartyInput): Party {
  if (input.adults === undefined && input.children === undefined) {
    const guests = input.guests ?? 0;
    if (!Number.isInteger(guests) || guests < 1) throw new ValidationError('Informe quantas pessoas', { field: 'guests' });
    return { adults: guests, children: 0, childrenAges: [], childrenMonths: [], babies: 0, cribsNeeded: 0, guests };
  }
  const adults = input.adults ?? 1;
  const children = input.children ?? 0;
  if (!Number.isInteger(adults) || adults < 1) throw new ValidationError('Informe ao menos um adulto', { field: 'adults' });
  if (!Number.isInteger(children) || children < 0) throw new ValidationError('Número de crianças inválido', { field: 'children' });
  const guests = adults + children;
  if (guests > MAXIMUM_PARTY_SIZE) throw new ValidationError('Número de pessoas inválido', { field: 'guests' });
  if (input.guests !== undefined && input.guests !== guests) throw new ValidationError('O total de pessoas precisa ser adultos + crianças', { field: 'guests' });
  const childrenAges = input.childrenAges ?? [];
  const isAgeValid = (age: number) => Number.isInteger(age) && age >= 0 && age <= MAXIMUM_CHILD_AGE;
  if (childrenAges.length !== children || !childrenAges.every(isAgeValid)) throw new ValidationError(AGE_MESSAGE, { field: 'childrenAges' });
  const babies = countBabies(childrenAges);
  const cribsNeeded = input.cribsNeeded ?? 0;
  if (!Number.isInteger(cribsNeeded) || cribsNeeded < 0 || cribsNeeded > babies) throw new ValidationError('Berços: no máximo um por bebê', { field: 'cribsNeeded' });
  return { adults, children, childrenAges: [...childrenAges], childrenMonths: resolveMonths({ childrenAges, childrenMonths: input.childrenMonths }), babies, cribsNeeded, guests };
}
