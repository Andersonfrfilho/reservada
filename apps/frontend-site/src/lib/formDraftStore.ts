// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { readSessionStorage, removeSessionStorage, writeSessionStorage } from './safeStorage';

const STORAGE_PREFIX = 'reservada:draft:';

// Document numbers live only here, for the lifetime of the page: never in sessionStorage.
const secretMemory = new Map<string, unknown>();

export type StoredDraft<TState> = { readonly state: TState; readonly secret: unknown };

export function saveDraft(params: { readonly key: string; readonly safe: unknown; readonly secret: unknown }): void {
  writeSessionStorage(STORAGE_PREFIX + params.key, JSON.stringify(params.safe));
  secretMemory.set(params.key, params.secret);
}

// `undefined` when nothing was kept or the stored text is not readable (it is dropped).
export function loadDraft<TState>(key: string): StoredDraft<TState> | undefined {
  const raw = readSessionStorage(STORAGE_PREFIX + key);
  if (raw === undefined) return undefined;
  try {
    return { state: JSON.parse(raw) as TState, secret: secretMemory.get(key) };
  } catch {
    removeSessionStorage(STORAGE_PREFIX + key);
    return undefined;
  }
}

export function clearDraft(key: string): void {
  removeSessionStorage(STORAGE_PREFIX + key);
  secretMemory.delete(key);
}
