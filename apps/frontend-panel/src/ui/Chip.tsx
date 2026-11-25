// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

export type ChipTone = 'amber' | 'green' | 'red' | 'gray' | 'teal' | 'peach';

export function Chip({ tone, children }: { tone: string; children: ReactNode }): ReactNode {
  return <span className={`chip chip-${tone}`}>{children}</span>;
}
