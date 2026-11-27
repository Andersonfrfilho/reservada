// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { GuestCompanion, GuestCompanionBody } from '../api/types';
import { isBrazilianMobilePhone, normalizePersonName, parseCompanionDocument } from './brazilianDocuments';
import { maskPhone, stripCountryCode } from './phoneMask';

export type CompanionDraft = {
  readonly key: number;
  // Set on a companion the server already holds (guest area): sending it without a document keeps the stored one.
  readonly id: string | undefined;
  readonly name: string;
  readonly ageGroup: 'adult' | 'child';
  readonly childAge: string;
  readonly dietaryNotes: string;
  readonly notes: string;
  readonly storedDocumentMasked: string | null;
  readonly isReplacingDocument: boolean;
  readonly document: string;
  readonly phone: string;
};

export type CompanionDraftErrors = { readonly name?: string; readonly childAge?: string; readonly document?: string; readonly phone?: string };

const MAXIMUM_CHILD_AGE = 17;

export function createEmptyDraft(key: number): CompanionDraft {
  return { key, id: undefined, name: '', ageGroup: 'adult', childAge: '', dietaryNotes: '', notes: '', storedDocumentMasked: null, isReplacingDocument: false, document: '', phone: '' };
}

export function draftFromCompanion(params: { readonly companion: GuestCompanion; readonly key: number }): CompanionDraft {
  const { companion } = params;
  return {
    key: params.key, id: companion.id, name: companion.name, ageGroup: companion.ageGroup, childAge: companion.childAge === null ? '' : String(companion.childAge),
    dietaryNotes: companion.dietaryNotes, notes: companion.notes, storedDocumentMasked: companion.documentMasked, isReplacingDocument: false, document: '',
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

function validateDraft(params: { readonly draft: CompanionDraft; readonly isCompany: boolean }): CompanionDraftErrors {
  const { draft } = params;
  const errors: { -readonly [Key in keyof CompanionDraftErrors]: string } = {};
  if (draft.name.trim().length < 2) errors.name = 'Informe o nome.';
  if (draft.ageGroup === 'child' && !isChildAgeValid(draft.childAge)) errors.childAge = 'Informe a idade, de 0 a 17 anos.';
  if (!params.isCompany) return errors;
  if (needsNewDocument(draft)) {
    const parsed = draft.document.trim() === '' ? 'Informe o documento (CPF ou RG).' : parseCompanionDocument(draft.document);
    if (typeof parsed === 'string') errors.document = parsed;
  }
  if (draft.ageGroup === 'adult' && !isBrazilianMobilePhone(draft.phone)) errors.phone = 'Informe um celular com DDD.';
  return errors;
}

// Errors by draft key; a key with no entry is fine.
export function validateDrafts(params: { readonly drafts: readonly CompanionDraft[]; readonly isCompany: boolean }): Readonly<Record<number, CompanionDraftErrors>> {
  const errors: Record<number, CompanionDraftErrors> = {};
  for (const draft of params.drafts) {
    const found = validateDraft({ draft, isCompany: params.isCompany });
    if (Object.keys(found).length > 0) errors[draft.key] = found;
  }
  return errors;
}

export function toCompanionBodies(params: { readonly drafts: readonly CompanionDraft[]; readonly isCompany: boolean }): GuestCompanionBody[] {
  return params.drafts.map((draft) => ({
    ...(draft.id === undefined ? {} : { id: draft.id }),
    name: normalizePersonName(draft.name), ageGroup: draft.ageGroup, childAge: draft.ageGroup === 'child' ? Number(draft.childAge) : null,
    dietaryNotes: draft.dietaryNotes.trim(), notes: draft.notes.trim(),
    ...(params.isCompany && needsNewDocument(draft) ? { document: draft.document.trim() } : {}),
    ...(params.isCompany && draft.ageGroup === 'adult' ? { phone: draft.phone } : {}),
  }));
}
