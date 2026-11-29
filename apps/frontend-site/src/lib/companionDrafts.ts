// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { GuestCompanion, GuestCompanionBody } from '../api/types';
import { t } from '../i18n/messages';
import { isBrazilianMobilePhone, normalizePersonName, parseCompanionDocument } from './brazilianDocuments';
import { maskPhone, stripCountryCode } from './phoneMask';
import type { PartyDraft } from './party';
import type { Gender } from './welcome';

export type CompanionDraft = {
  readonly key: number;
  // Set on a companion the server already holds (guest area): sending it without a document keeps the stored one.
  readonly id: string | undefined;
  readonly name: string;
  readonly ageGroup: 'adult' | 'child';
  // Place among the people of the same group: adult slots are the people besides the booker, child slots are the children.
  readonly slot: number;
  readonly childAge: string;
  readonly dietaryNotes: string;
  readonly notes: string;
  // Optional, only for the welcome surprise; '' = not informed.
  readonly gender: Gender | '';
  // ISO date; '' = not informed.
  readonly birthDate: string;
  readonly storedDocumentMasked: string | null;
  readonly isReplacingDocument: boolean;
  readonly document: string;
  readonly phone: string;
};

export type CompanionDraftErrors = { readonly name?: string; readonly childAge?: string; readonly document?: string; readonly phone?: string };

const MAXIMUM_CHILD_AGE = 17;

const CHILD_KEY_OFFSET = 1000;

// Stable per place, so the errors and the open section survive a change of the counts.
export function slotDraftKey(params: { readonly ageGroup: 'adult' | 'child'; readonly slot: number }): number {
  return (params.ageGroup === 'child' ? CHILD_KEY_OFFSET : 0) + params.slot + 1;
}

export function createEmptyDraft(key: number, slot = 0): CompanionDraft {
  return { key, id: undefined, slot, name: '', ageGroup: 'adult', childAge: '', dietaryNotes: '', notes: '', gender: '', birthDate: '', storedDocumentMasked: null, isReplacingDocument: false, document: '', phone: '' };
}

export function draftFromCompanion(params: { readonly companion: GuestCompanion; readonly key: number }): CompanionDraft {
  const { companion } = params;
  return {
    key: params.key, id: companion.id, slot: companion.slot, name: companion.name, ageGroup: companion.ageGroup, childAge: companion.childAge === null ? '' : String(companion.childAge),
    dietaryNotes: companion.dietaryNotes, notes: companion.notes, gender: companion.gender ?? '', birthDate: companion.birthDate ?? '', storedDocumentMasked: companion.documentMasked, isReplacingDocument: false, document: '',
    phone: companion.phone === null ? '' : maskPhone(stripCountryCode(companion.phone)),
  };
}

function needsNewDocument(draft: CompanionDraft): boolean {
  return draft.storedDocumentMasked === null || draft.isReplacingDocument;
}

function isChildAgeValid(raw: string): boolean {
  const age = Number(raw);
  return raw.trim() !== '' && Number.isInteger(age) && age >= 0 && age <= MAXIMUM_CHILD_AGE;
}

export function isDraftEmpty(draft: CompanionDraft): boolean {
  return draft.id === undefined && [draft.name, draft.dietaryNotes, draft.notes, draft.document, draft.phone].every((text) => text.trim() === '');
}

// One draft per place of the party (adults − 1 and children), keeping what was typed; a child's age comes from the party.
export function buildSlotDrafts(params: { readonly party: PartyDraft; readonly current: readonly CompanionDraft[] }): CompanionDraft[] {
  const byKey = new Map(params.current.map((draft) => [draft.key, draft]));
  const adults = Array.from({ length: params.party.adults - 1 }, (_unused, slot): CompanionDraft => {
    const key = slotDraftKey({ ageGroup: 'adult', slot });
    return byKey.get(key) ?? createEmptyDraft(key, slot);
  });
  const children = Array.from({ length: params.party.children }, (_unused, slot): CompanionDraft => {
    const key = slotDraftKey({ ageGroup: 'child', slot });
    return { ...(byKey.get(key) ?? { ...createEmptyDraft(key, slot), ageGroup: 'child' as const }), childAge: params.party.ages[slot] ?? '' };
  });
  return [...adults, ...children];
}

function validateDraft(params: { readonly draft: CompanionDraft; readonly isCompany: boolean }): CompanionDraftErrors {
  const { draft } = params;
  const errors: { -readonly [Key in keyof CompanionDraftErrors]: string } = {};
  if (draft.name.trim().length < 2) errors.name = t('forms.companion.name');
  if (draft.ageGroup === 'child' && !isChildAgeValid(draft.childAge)) errors.childAge = t('forms.companion.childAge');
  if (!params.isCompany) return errors;
  if (needsNewDocument(draft)) {
    const parsed = draft.document.trim() === '' ? t('forms.companion.document') : parseCompanionDocument(draft.document, t);
    if (typeof parsed === 'string') errors.document = parsed;
  }
  if (draft.ageGroup === 'adult' && !isBrazilianMobilePhone(draft.phone)) errors.phone = t('forms.companion.mobile');
  return errors;
}

// Errors by draft key; a key with no entry is fine.
export function validateDrafts(params: { readonly drafts: readonly CompanionDraft[]; readonly isCompany: boolean }): Readonly<Record<number, CompanionDraftErrors>> {
  const errors: Record<number, CompanionDraftErrors> = {};
  for (const draft of params.drafts) {
    if (!params.isCompany && isDraftEmpty(draft)) continue;
    const found = validateDraft({ draft, isCompany: params.isCompany });
    if (Object.keys(found).length > 0) errors[draft.key] = found;
  }
  return errors;
}

export function toCompanionBodies(params: { readonly drafts: readonly CompanionDraft[]; readonly isCompany: boolean }): GuestCompanionBody[] {
  return params.drafts.filter((draft) => params.isCompany || !isDraftEmpty(draft)).map((draft) => ({
    ...(draft.id === undefined ? {} : { id: draft.id }),
    slot: draft.slot,
    name: normalizePersonName(draft.name), ageGroup: draft.ageGroup, childAge: draft.ageGroup === 'child' ? Number(draft.childAge) : null,
    dietaryNotes: draft.dietaryNotes.trim(), notes: draft.notes.trim(), gender: draft.gender === '' ? null : draft.gender, birthDate: draft.birthDate === '' ? null : draft.birthDate,
    ...(params.isCompany && needsNewDocument(draft) ? { document: draft.document.trim() } : {}),
    ...(params.isCompany && draft.ageGroup === 'adult' ? { phone: draft.phone } : {}),
  }));
}
