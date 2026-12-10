// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { PortalCommissionView } from './channelConnection.types';
import { BASIS_POINTS_PER_UNIT, PORTAL_COMMISSION_DEFAULTS } from './channelPricing.constant';

// Gross-up, not "price x (1 + markup)": after the portal takes `markup` of what the guest pays, the company still nets the site price.
// Integer cents, half rounds up (price and markup are integers, so the result never depends on float division).
export function applyPortalMarkup(params: { readonly priceCents: number; readonly markupBasisPoints: number }): number {
  if (params.markupBasisPoints <= 0) return params.priceCents;
  const keptBasisPoints = BASIS_POINTS_PER_UNIT - params.markupBasisPoints;
  return Math.floor((params.priceCents * BASIS_POINTS_PER_UNIT * 2 + keptBasisPoints) / (keptBasisPoints * 2));
}

// The stored percentages over the defaults: a portal never saved shows the reference value.
export function mergePortalCommissions(stored: Readonly<Record<string, number | null>> | null): PortalCommissionView[] {
  return PORTAL_COMMISSION_DEFAULTS.map((entry) => ({
    portal: entry.portal, label: entry.label, note: entry.note,
    percentBasisPoints: stored !== null && entry.portal in stored ? (stored[entry.portal] ?? null) : entry.defaultBasisPoints,
  }));
}
