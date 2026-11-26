// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { OfferItem } from '../offer.types';
import { Icon } from './Icon';

export function PillList({ pills }: { readonly pills: readonly OfferItem[] }): ReactNode {
  return (
    <ul className="pill-list">
      {pills.map((pill) => (
        <li key={`${pill.icon}-${pill.label}`} title={pill.tip}><Icon name={pill.icon} /><span>{pill.label}</span></li>
      ))}
    </ul>
  );
}
