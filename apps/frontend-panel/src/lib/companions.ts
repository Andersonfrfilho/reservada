// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { Companion } from '@/api/types';

export const AGE_GROUP_LABEL: Readonly<Record<Companion['ageGroup'], string>> = { adult: 'Adulto', child: 'Criança' };

export function describeChildAge(age: number): string {
  if (age === 0) return 'menos de 1 ano';
  return age === 1 ? '1 ano' : `${age} anos`;
}

export function describeAgeGroup(companion: Pick<Companion, 'ageGroup' | 'childAge'>): string {
  if (companion.ageGroup === 'adult') return AGE_GROUP_LABEL.adult;
  return companion.childAge === null ? AGE_GROUP_LABEL.child : `${AGE_GROUP_LABEL.child} · ${describeChildAge(companion.childAge)}`;
}

export function describeCompanionsCount(count: number): string {
  return count === 1 ? '1 acompanhante' : `${count} acompanhantes`;
}
