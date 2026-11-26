// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export const SPLIT_STORAGE_KEY = 'reservada.panel.sitePreviewSplit';
export const SPLIT_DEFAULT_RATIO = 50;
export const SPLIT_MINIMUM_RATIO = 25;
export const SPLIT_MAXIMUM_RATIO = 75;
export const SPLIT_KEYBOARD_STEP = 5;

export type SplitState = { readonly isSplit: boolean; readonly ratio: number };

export function clampSplitRatio(ratio: number): number {
  if (!Number.isFinite(ratio)) return SPLIT_DEFAULT_RATIO;
  return Math.min(SPLIT_MAXIMUM_RATIO, Math.max(SPLIT_MINIMUM_RATIO, ratio));
}

// Reads what an earlier visit saved; anything missing, broken or out of range falls back to "closed, 50/50".
export function parseSplitState(raw: string | null): SplitState {
  const fallback: SplitState = { isSplit: false, ratio: SPLIT_DEFAULT_RATIO };
  if (raw === null) return fallback;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== 'object' || value === null) return fallback;
    const { isSplit, ratio } = value as { isSplit?: unknown; ratio?: unknown };
    return { isSplit: isSplit === true, ratio: typeof ratio === 'number' ? clampSplitRatio(ratio) : SPLIT_DEFAULT_RATIO };
  } catch {
    return fallback;
  }
}

// Typed locally so this file also type-checks in the API test project, which has no DOM lib.
type StorageLike = { getItem(key: string): string | null; setItem(key: string, value: string): void };

function browserStorage(): StorageLike {
  return (globalThis as unknown as { readonly localStorage: StorageLike }).localStorage;
}

export function loadSplitState(): SplitState {
  try {
    return parseSplitState(browserStorage().getItem(SPLIT_STORAGE_KEY));
  } catch {
    return parseSplitState(null);
  }
}

export function saveSplitState(state: SplitState): void {
  try {
    browserStorage().setItem(SPLIT_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage can be blocked or full: the split still works, it just is not remembered.
  }
}

export function ratioFromPointer(params: { readonly pointerX: number; readonly gridLeft: number; readonly gridWidth: number }): number {
  if (params.gridWidth <= 0) return SPLIT_DEFAULT_RATIO;
  return clampSplitRatio(((params.pointerX - params.gridLeft) / params.gridWidth) * 100);
}
