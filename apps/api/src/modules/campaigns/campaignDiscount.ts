// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export function applyDiscount(params: { readonly priceCents: number; readonly discountPercent: number }): number {
  return Math.round(params.priceCents * (100 - params.discountPercent) / 100);
}
