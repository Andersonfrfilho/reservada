// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { ValidationError } from '@/shared/errors/AppError';

export const MAXIMUM_CHILD_AGE = 17;
export const MAXIMUM_PARTY_SIZE = 1000;
// Child companion slots are stored after every possible adult slot, so changing the adult count never moves a child.
export const CHILD_SLOT_OFFSET = 1000;

export type PartyInput = {
  readonly guests?: number | undefined;
  readonly adults?: number | undefined;
  readonly children?: number | undefined;
  readonly childrenAges?: readonly number[] | undefined;
};

export type Party = {
  readonly adults: number;
  readonly children: number;
  readonly childrenAges: readonly number[];
  readonly guests: number;
};

const AGE_MESSAGE = 'Informe a idade de cada criança (0 a 17 anos)';

// Adults + children is the truth; a request that only knows the total ("guests") is a group of adults.
export function resolveParty(input: PartyInput): Party {
  if (input.adults === undefined && input.children === undefined) {
    const guests = input.guests ?? 0;
    if (!Number.isInteger(guests) || guests < 1) throw new ValidationError('Informe quantas pessoas', { field: 'guests' });
    return { adults: guests, children: 0, childrenAges: [], guests };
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
  return { adults, children, childrenAges: [...childrenAges], guests };
}

function describeAgeList(ages: readonly number[]): string {
  const [only] = ages;
  if (ages.length === 1 && only !== undefined) return only === 0 ? 'menos de 1 ano' : only === 1 ? '1 ano' : `${only} anos`;
  const parts = ages.map((age) => (age === 0 ? 'menos de 1' : String(age)));
  return `${parts.slice(0, -1).join(', ')} e ${parts[parts.length - 1]} anos`;
}

// "2 adultos · 1 criança (6 anos)", "1 adulto · 2 crianças (6 e 9 anos)"
export function describeParty(params: { readonly adults: number; readonly children: number; readonly childrenAges: readonly number[] }): string {
  const adultsText = `${params.adults} ${params.adults === 1 ? 'adulto' : 'adultos'}`;
  if (params.children === 0) return adultsText;
  const agesText = params.childrenAges.length === 0 ? '' : ` (${describeAgeList(params.childrenAges)})`;
  return `${adultsText} · ${params.children} ${params.children === 1 ? 'criança' : 'crianças'}${agesText}`;
}
