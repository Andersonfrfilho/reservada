// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export const AUTO_START_VOLUME_STEP = 1;

export type FirstGestureAction = 'resume' | 'auto-start' | 'wait' | 'none';

// The menu page is read in public places: it never starts sound by itself.
export function isMenuPath(pathname: string): boolean {
  return /(^|\/)cardapio(\/|$)/.test(pathname);
}

// What the first gesture of a visit does. `wait` keeps the listeners armed (the visitor is on a page that must stay silent).
export function decideFirstGesture(params: { readonly isOn: boolean; readonly hasStoredChoice: boolean; readonly startsAutomatically: boolean; readonly pathname: string }): FirstGestureAction {
  if (params.isOn) return 'resume';
  if (params.hasStoredChoice || !params.startsAutomatically) return 'none';
  return isMenuPath(params.pathname) ? 'wait' : 'auto-start';
}
