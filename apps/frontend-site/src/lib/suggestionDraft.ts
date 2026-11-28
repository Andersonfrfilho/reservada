// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { SuggestionPreviewBody } from '../api/types';
import type { CompanionDraft } from './companionDrafts';
import type { PartyDraft } from './party';
import type { WelcomeDraft } from './welcome';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

type DraftInput = {
  readonly kind: SuggestionPreviewBody['kind'];
  readonly packageId: string;
  readonly checkIn: string;
  readonly checkOut: string;
  readonly party: PartyDraft;
  readonly welcome: WelcomeDraft;
  readonly companions: readonly CompanionDraft[];
};

function orNull(value: string): string | null {
  return value === '' ? null : value;
}

// What the form knows so far, in the shape the preview endpoint matches rules on; undefined until there is an arrival day.
export function buildSuggestionDraft(input: DraftInput): Omit<SuggestionPreviewBody, 'acceptsOffers'> | undefined {
  if (!ISO_DATE.test(input.checkIn)) return undefined;
  const ages = input.party.ages.map(Number).filter((age) => Number.isInteger(age) && age >= 0 && age <= 17);
  return {
    kind: input.kind, packageId: input.packageId === '' ? null : input.packageId, checkIn: input.checkIn, checkOut: ISO_DATE.test(input.checkOut) ? input.checkOut : null,
    adults: Math.max(1, input.party.adults), children: input.party.children, childrenAges: ages, occasionKind: orNull(input.welcome.occasionKind),
    booker: { birthDate: ISO_DATE.test(input.welcome.bookerBirthDate) ? input.welcome.bookerBirthDate : null, gender: orNull(input.welcome.bookerGender) },
    companions: input.companions.map((person) => ({ birthDate: ISO_DATE.test(person.birthDate) ? person.birthDate : null, gender: orNull(person.gender) })),
  };
}
