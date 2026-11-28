// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { OfferItem } from '../offer.types';
import { splitPills } from '../pillSplit';
import { Chip } from './Chip';

type PillListProps = { readonly pills: readonly OfferItem[]; readonly maxVisible?: number };

export function PillList({ pills, maxVisible = pills.length }: PillListProps): ReactNode {
  const { visible, hiddenCount, hiddenSummary } = splitPills(pills, maxVisible);
  return (
    <ul className="pill-list">
      {visible.map((pill) => (
        <Chip key={`${pill.icon}-${pill.label}`} item={pill} />
      ))}
      {hiddenCount > 0 && (
        <li className="pill-more" data-tip={hiddenSummary} aria-label={`Mais ${hiddenCount}: ${hiddenSummary}`}>+{hiddenCount}</li>
      )}
    </ul>
  );
}
