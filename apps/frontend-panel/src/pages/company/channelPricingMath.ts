// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { formatCents } from '@/lib/format';

const BASIS_POINTS_PER_UNIT = 10_000;
// Same ceiling as the API: above it the price on the portals would be about double.
export const PORTAL_MARKUP_MAXIMUM_BASIS_POINTS = 5000;
const EXAMPLE_PRICE_CENTS = 105_000;

// Same gross-up as the server (`channelPricing.ts`): the portal keeps its commission and the company still nets the site price.
export function grossUpCents(params: { readonly priceCents: number; readonly basisPoints: number }): number {
  if (params.basisPoints <= 0) return params.priceCents;
  const kept = BASIS_POINTS_PER_UNIT - params.basisPoints;
  return Math.floor((params.priceCents * BASIS_POINTS_PER_UNIT * 2 + kept) / (kept * 2));
}

// "18", "18,5" or "18.25" (up to 2 decimals) -> basis points; anything else is undefined. Digits only: no float touches the value.
export function parsePercentToBasisPoints(text: string): number | undefined {
  const match = /^(\d{1,2})(?:[.,](\d{1,2}))?$/.exec(text.trim());
  if (!match) return undefined;
  return Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
}

export function formatBasisPointsAsPercent(basisPoints: number | null): string {
  if (basisPoints === null) return '';
  const whole = Math.floor(basisPoints / 100);
  const fraction = basisPoints % 100;
  if (fraction === 0) return String(whole);
  return `${whole},${String(fraction).padStart(2, '0').replace(/0$/, '')}`;
}

export function describeMarkupExample(basisPoints: number): string {
  const marked = grossUpCents({ priceCents: EXAMPLE_PRICE_CENTS, basisPoints });
  if (basisPoints <= 0) return `Diária no site ${formatCents(EXAMPLE_PRICE_CENTS)} → nos portais o mesmo valor, sem acréscimo.`;
  return `Diária no site ${formatCents(EXAMPLE_PRICE_CENTS)} → nos portais ${formatCents(marked)}; depois de ${formatBasisPointsAsPercent(basisPoints)}% de comissão o estabelecimento recebe ${formatCents(EXAMPLE_PRICE_CENTS)}.`;
}

// The biggest commission the team filled in (null when none): the markup that leaves the company whole on the dearest portal.
export function highestCommission(commissions: readonly { readonly percentBasisPoints: number | null }[]): number | null {
  const filled = commissions.flatMap((entry) => (entry.percentBasisPoints === null ? [] : [entry.percentBasisPoints]));
  return filled.length === 0 ? null : Math.max(...filled);
}
