// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.

export const FAB_PEEK_SESSION_KEY = 'fab-peek-shown';
export const FAB_PEEK_START_DELAY_MILLISECONDS = 4000;
export const FAB_PEEK_VISIBLE_MILLISECONDS = 3500;
// Phones and narrow windows: the figure comes out of the button's left side and peeks by itself once per visit.
export const FAB_PEEK_AUTO_QUERY = '(hover: none), (max-width: 860px)';
export const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

export type FabPeekScheduleParams = {
  readonly hasFigure: boolean;
  readonly isEnabled: boolean;
  readonly isAutoLayout: boolean;
  readonly isReducedMotion: boolean;
  readonly wasShown: boolean;
};

// Reduced motion never auto-peeks: the visitor only gets the figure on hover/focus, with a fade instead of a slide.
export function shouldSchedulePeek(params: FabPeekScheduleParams): boolean {
  return params.hasFigure && params.isEnabled && params.isAutoLayout && !params.isReducedMotion && !params.wasShown;
}

type StorageReader = Pick<Storage, 'getItem'>;
type StorageWriter = Pick<Storage, 'setItem'>;

export function wasPeekShown(storage: StorageReader | undefined): boolean {
  try {
    return storage?.getItem(FAB_PEEK_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

export function markPeekShown(storage: StorageWriter | undefined): void {
  try {
    storage?.setItem(FAB_PEEK_SESSION_KEY, '1');
  } catch {
    // Storage blocked (private window): the peek may repeat on the next page load, which is harmless.
  }
}

export function readSessionStorage(): Storage | undefined {
  try {
    return window.sessionStorage;
  } catch {
    return undefined;
  }
}
