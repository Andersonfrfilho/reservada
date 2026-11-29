// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { t } from '../../i18n/messages';
import type { OfferItem } from '../offer.types';
import { Icon } from './Icon';

// Prototype chip tooltip: explicit text wins, otherwise it is derived from the chip kind (icon).
export function describeChip({ icon, label, tip }: OfferItem): string {
  const capacity = new RegExp(t('showcase.chip.capacityPattern'), 'i').exec(label)?.[1];
  if (capacity !== undefined) return t('showcase.chip.capacity', { count: Number(capacity) });
  if (tip !== undefined && tip.trim() !== '') return tip;
  if (icon === 'clock') return t('showcase.chip.hours', { label });
  if (icon === 'calendar') return t('showcase.chip.period', { label });
  if (icon === 'users') return t('showcase.chip.audience', { label });
  return t('showcase.chip.included', { label });
}

export function Chip({ item, tooltip }: { readonly item: OfferItem; readonly tooltip?: string }): ReactNode {
  return <li data-tip={tooltip ?? describeChip(item)}><Icon name={item.icon} /><span>{item.label}</span></li>;
}
