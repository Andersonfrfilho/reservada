// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

export type PartyIconKind = 'adult' | 'child' | 'baby';

// Neutral figures that differ only in size and proportion (no gendered clothing): adult tall, child smaller, baby a big head on a small body.
const FIGURES: Readonly<Record<PartyIconKind, { readonly head: { cx: number; cy: number; r: number }; readonly body: string }>> = {
  adult: { head: { cx: 12, cy: 5, r: 2.6 }, body: 'M7 21v-6.5a5 5 0 0 1 10 0V21M10 21v-4m4 4v-4' },
  child: { head: { cx: 12, cy: 9, r: 2.4 }, body: 'M8.5 21v-4.2a3.5 3.5 0 0 1 7 0V21' },
  baby: { head: { cx: 12, cy: 11, r: 3.6 }, body: 'M9 21v-2.2a3 3 0 0 1 6 0V21' },
};

export function PartyIcon({ kind }: { readonly kind: PartyIconKind }): ReactNode {
  const figure = FIGURES[kind];
  return (
    <svg className="icon party-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx={figure.head.cx} cy={figure.head.cy} r={figure.head.r} />
      <path d={figure.body} />
    </svg>
  );
}
