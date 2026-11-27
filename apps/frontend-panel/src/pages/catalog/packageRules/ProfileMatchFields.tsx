// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { describeProfileMatch } from '../../../../../api/src/shared/booking/packageBookingRules';
import type { PriceProfile } from '@/api/packageRulesApi';
import { formatCents } from '@/lib/format';
import { Toggle } from '@/ui/Field';
import { Stepper } from '@/ui/Stepper';

const MAXIMUM_ADULTS = 20;
const MAXIMUM_CHILDREN = 20;
const DEFAULT_MATCH = { adults: { min: 2, max: 2 }, children: { min: 0, max: 0 }, requiresPet: false } as const;

type ProfileMatchFieldsProps = { readonly profile: PriceProfile; readonly onChange: (profile: PriceProfile) => void };

export function defaultMatch(): NonNullable<PriceProfile['match']> {
  return DEFAULT_MATCH;
}

// "2 adultos · 1–2 crianças → R$ 2.450" — what the guest pays for that party.
export function summarizeProfile(profile: PriceProfile): string {
  if (profile.match === undefined) return '';
  return `${describeProfileMatch(profile.match)} → ${formatCents(profile.priceCents)}`;
}

function countUnit(singular: string, plural: string): (value: number) => string {
  return (value) => (value === 1 ? singular : plural);
}

export function ProfileMatchFields({ profile, onChange }: ProfileMatchFieldsProps): ReactNode {
  const match = profile.match ?? DEFAULT_MATCH;
  const adults = match.adults ?? DEFAULT_MATCH.adults;
  const children = match.children ?? DEFAULT_MATCH.children;
  const update = (changes: Partial<NonNullable<PriceProfile['match']>>) => onChange({ ...profile, match: { ...match, ...changes } });
  return (
    <div className="rules-match">
      <Stepper label="Adultos, no mínimo" value={adults.min} minimum={1} maximum={adults.max} unit={countUnit('adulto', 'adultos')} onChange={(min) => update({ adults: { ...adults, min } })} />
      <Stepper label="Adultos, no máximo" value={adults.max} minimum={adults.min} maximum={MAXIMUM_ADULTS} unit={countUnit('adulto', 'adultos')} onChange={(max) => update({ adults: { ...adults, max } })} />
      <Stepper label="Crianças, no mínimo" value={children.min} minimum={0} maximum={children.max} unit={countUnit('criança', 'crianças')} onChange={(min) => update({ children: { ...children, min } })} />
      <Stepper label="Crianças, no máximo" value={children.max} minimum={children.min} maximum={MAXIMUM_CHILDREN} unit={countUnit('criança', 'crianças')} onChange={(max) => update({ children: { ...children, max } })} />
      <Toggle label="Só para quem leva pet" isChecked={match.requiresPet === true} onChange={(requiresPet) => update({ requiresPet })} />
      <p className="hint rules-match-summary">{summarizeProfile({ ...profile, match })}</p>
    </div>
  );
}
