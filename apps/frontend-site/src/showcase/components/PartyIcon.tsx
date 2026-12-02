// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

export type PartyIconKind = 'adult' | 'child' | 'baby';

// Neutral figures that differ only in size and proportion (no gendered clothing): adult tall, child smaller, baby a big head on a small body.
const FIGURES: Readonly<Record<PartyIconKind, { readonly head: { cx: number; cy: number; r: number }; readonly body: string }>> = {
  adult: { head: { cx: 12, cy: 5.5, r: 3.2 }, body: 'M5.5 21v-6.5a6.5 6.5 0 0 1 13 0V21' },
  child: { head: { cx: 12, cy: 10, r: 3 }, body: 'M7 21v-3.5a5 5 0 0 1 10 0V21' },
  baby: { head: { cx: 12, cy: 12.5, r: 4.6 }, body: 'M8.5 21v-.5a3.5 3.5 0 0 1 7 0v.5' },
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
