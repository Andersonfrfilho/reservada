// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { CompanionDraft } from './companionDrafts';

export type CompanionDocuments = Readonly<Record<number, string>>;

// A draft in storage never carries a document number: those stay in page memory (see formDraftStore).
export function stripCompanionDocuments(drafts: readonly CompanionDraft[]): { readonly safe: readonly CompanionDraft[]; readonly documents: CompanionDocuments } {
  const documents: Record<number, string> = {};
  const safe = drafts.map((draft) => {
    if (draft.document !== '') documents[draft.key] = draft.document;
    return draft.document === '' ? draft : { ...draft, document: '' };
  });
  return { safe, documents };
}

export function restoreCompanionDocuments(params: { readonly drafts: readonly CompanionDraft[]; readonly documents: CompanionDocuments | undefined }): readonly CompanionDraft[] {
  const { documents } = params;
  if (documents === undefined) return params.drafts;
  return params.drafts.map((draft) => (documents[draft.key] === undefined ? draft : { ...draft, document: documents[draft.key] ?? '' }));
}

// Restoring over the form as it opens: what the visitor asked for now (a package, dates, the account's own data) wins over the draft.
export function mergeRestored<TValues extends object>(params: { readonly current: TValues; readonly stored: TValues; readonly preferCurrent: readonly (keyof TValues)[] }): TValues {
  const merged: TValues = { ...params.current, ...params.stored };
  for (const key of params.preferCurrent) {
    const currentValue = params.current[key];
    if (currentValue !== '' && currentValue !== undefined) merged[key] = currentValue;
  }
  return merged;
}
