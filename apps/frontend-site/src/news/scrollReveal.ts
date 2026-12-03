// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export type RevealDecision = 'instant' | 'animate' | 'wait';

type RevealDecisionParams = {
  readonly top: number;
  readonly bottom: number;
  readonly viewportHeight: number;
  readonly isIntersecting: boolean;
  readonly isInitialPass: boolean;
};

// Above the viewport (fast scroll) or already on screen at load: show without motion, so nobody meets blank text.
export function decideReveal(params: RevealDecisionParams): RevealDecision {
  if (params.bottom <= 0) return 'instant';
  if (params.isInitialPass && params.top < params.viewportHeight) return 'instant';
  return params.isIntersecting ? 'animate' : 'wait';
}

type ReadingProgressParams = { readonly articleTop: number; readonly articleHeight: number; readonly viewportHeight: number };

export function computeReadingProgress(params: ReadingProgressParams): number {
  const scrollable = params.articleHeight - params.viewportHeight;
  if (scrollable <= 0) return params.articleTop <= 0 ? 100 : 0;
  const ratio = -params.articleTop / scrollable;
  return Math.round(Math.min(1, Math.max(0, ratio)) * 1000) / 10;
}
