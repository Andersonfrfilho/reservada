// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { OfferItem } from './offer.types';

export type PillSplit = { readonly visible: readonly OfferItem[]; readonly hiddenCount: number; readonly hiddenSummary: string };

export function splitPills(pills: readonly OfferItem[], maxVisible: number): PillSplit {
  const hidden = pills.slice(maxVisible);
  return { visible: pills.slice(0, maxVisible), hiddenCount: hidden.length, hiddenSummary: hidden.map((pill) => pill.label).join(' · ') };
}
