// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { Companion } from '@/api/types';

import { describeChildAge, isBabyAge } from '../../../api/src/shared/booking/partyAges';

export const AGE_GROUP_LABEL: Readonly<Record<Companion['ageGroup'], string>> = { adult: 'Adulto', child: 'Criança' };

export { describeChildAge } from '../../../api/src/shared/booking/partyAges';

export function describeAgeGroup(companion: Pick<Companion, 'ageGroup' | 'childAge'>): string {
  if (companion.ageGroup === 'adult') return AGE_GROUP_LABEL.adult;
  if (companion.childAge === null) return AGE_GROUP_LABEL.child;
  return `${isBabyAge(companion.childAge) ? 'Bebê' : AGE_GROUP_LABEL.child} · ${describeChildAge({ age: companion.childAge })}`;
}

export function describeCompanionsCount(count: number): string {
  return count === 1 ? '1 acompanhante' : `${count} acompanhantes`;
}
