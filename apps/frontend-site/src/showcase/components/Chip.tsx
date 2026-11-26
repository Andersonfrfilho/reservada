// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { OfferItem } from '../offer.types';
import { Icon } from './Icon';

const CAPACITY_PATTERN = /^até\s+(\d+)/i;

// Prototype chip tooltip: explicit text wins, otherwise it is derived from the chip kind (icon).
export function describeChip({ icon, label, tip }: OfferItem): string {
  const capacity = CAPACITY_PATTERN.exec(label)?.[1];
  if (capacity !== undefined) return `Capacidade máxima: ${capacity} ${capacity === '1' ? 'pessoa' : 'pessoas'}`;
  if (tip !== undefined && tip.trim() !== '') return tip;
  if (icon === 'clock') return `Horário de funcionamento: ${label}`;
  if (icon === 'calendar') return `Período da reserva: ${label}`;
  if (icon === 'users') return `Público: ${label}`;
  return `Incluso: ${label}`;
}

export function Chip({ item, tooltip }: { readonly item: OfferItem; readonly tooltip?: string }): ReactNode {
  return <li data-tip={tooltip ?? describeChip(item)}><Icon name={item.icon} /><span>{item.label}</span></li>;
}
