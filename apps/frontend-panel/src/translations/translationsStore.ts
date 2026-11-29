// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useSyncExternalStore } from 'react';

import { errorMessage } from '@/api/http';

import { getTranslationsEditor, type TranslationEntity, type TranslationsEditor } from './translationsApi';

export type TranslationsState = { readonly editor: TranslationsEditor | undefined; readonly error: string | undefined; readonly isLoading: boolean };

// One shared copy of the editor data: the Traduções page and every TranslationsField embedded in other editors read and update it together.
let state: TranslationsState = { editor: undefined, error: undefined, isLoading: false };
let inflight: Promise<void> | undefined;
const listeners = new Set<() => void>();

function publish(next: TranslationsState): void {
  state = next;
  listeners.forEach((listener) => listener());
}

export function reloadTranslations(): Promise<void> {
  if (inflight) return inflight;
  publish({ ...state, isLoading: true });
  inflight = getTranslationsEditor()
    .then((editor) => publish({ editor, error: undefined, isLoading: false }))
    .catch((caught: unknown) => publish({ ...state, error: errorMessage(caught), isLoading: false }))
    .finally(() => { inflight = undefined; });
  return inflight;
}

export function replaceTranslationEntity(updated: TranslationEntity): void {
  if (!state.editor) return;
  const entities = state.editor.entities.map((entity) => (entity.entityType === updated.entityType && entity.entityKey === updated.entityKey ? updated : entity));
  publish({ ...state, editor: { ...state.editor, entities } });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useTranslations(): TranslationsState & { readonly reload: () => void } {
  const current = useSyncExternalStore(subscribe, () => state);
  useEffect(() => {
    if (state.editor === undefined && !state.isLoading) void reloadTranslations();
  }, []);
  return { ...current, reload: () => void reloadTranslations() };
}
