// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { OfferItem } from '../offer.types';
import { Chip } from './Chip';

export function PillList({ pills }: { readonly pills: readonly OfferItem[] }): ReactNode {
  return (
    <ul className="pill-list">
      {pills.map((pill) => (
        <Chip key={`${pill.icon}-${pill.label}`} item={pill} />
      ))}
    </ul>
  );
}
