// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { ageOn } from './birthday';
import { isDraftEmpty, type CompanionDraft } from './companionDrafts';
import { normalizeHistoryName, type CompanionHistoryEntry } from '../../../api/src/shared/booking/companionHistory';

export type HistoryFill = {
  readonly drafts: readonly CompanionDraft[];
  // For a child: the place among the children and the age (in years) their birth date gives today, when it is a plausible child age.
  readonly childAge: { readonly slot: number; readonly years: number } | undefined;
};

const MAXIMUM_CHILD_AGE = 17;

function nextFreeDraft(params: { readonly drafts: readonly CompanionDraft[]; readonly ageGroup: CompanionDraft['ageGroup'] }): CompanionDraft | undefined {
  return params.drafts.find((draft) => draft.ageGroup === params.ageGroup && isDraftEmpty(draft));
}

// The people worth offering: not already on the form, and with a free place in their group.
export function listHistoryChips(params: { readonly history: readonly CompanionHistoryEntry[]; readonly drafts: readonly CompanionDraft[] }): CompanionHistoryEntry[] {
  const present = new Set(params.drafts.map((draft) => normalizeHistoryName(draft.name)).filter((name) => name !== ''));
  return params.history.filter((entry) => !present.has(normalizeHistoryName(entry.name)) && nextFreeDraft({ drafts: params.drafts, ageGroup: entry.ageGroup }) !== undefined);
}

// Name, gender, birth date and diet go to the next free place of the same group; documents and phones are never touched.
export function fillNextSlot(params: { readonly drafts: readonly CompanionDraft[]; readonly entry: CompanionHistoryEntry; readonly today: string }): HistoryFill | undefined {
  const { entry } = params;
  const target = nextFreeDraft({ drafts: params.drafts, ageGroup: entry.ageGroup });
  if (target === undefined) return undefined;
  const filled: CompanionDraft = { ...target, name: entry.name, gender: entry.gender ?? '', birthDate: entry.birthDate ?? '', dietaryNotes: entry.dietaryRestriction ?? '' };
  const years = entry.ageGroup === 'child' && entry.birthDate !== undefined ? ageOn(entry.birthDate, params.today) : undefined;
  const isPlausible = years !== undefined && years >= 0 && years <= MAXIMUM_CHILD_AGE;
  return {
    drafts: params.drafts.map((draft) => (draft.key === target.key ? filled : draft)),
    childAge: isPlausible ? { slot: target.slot, years } : undefined,
  };
}
