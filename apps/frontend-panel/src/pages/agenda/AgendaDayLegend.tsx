// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { Tooltip } from '@/ui/Tooltip';

import { DAY_KINDS } from './agendaInsights';

// What the day colours mean (the grid's own legend covers only the bars).
export function AgendaDayLegend(): ReactNode {
  return (
    <ul className="agenda-day-legend" aria-label="Cores dos dias">
      {DAY_KINDS.map((entry) => (
        <li key={entry.kind}>
          <Tooltip isWide text={entry.hint}>
            <span className={`agenda-tag agenda-tag--${entry.kind}`} tabIndex={0}><span className="agenda-tag-dot" aria-hidden="true" />{entry.label}</span>
          </Tooltip>
        </li>
      ))}
    </ul>
  );
}
