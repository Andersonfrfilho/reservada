// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// The company's discount for paying by Pix, pure and shared by the API, the panel and the site (relative import). Whole cents, rounded to the nearest.
export function pixDiscountCents(params: { readonly amountCents: number; readonly percent: number }): number {
  if (params.amountCents <= 0 || params.percent <= 0) return 0;
  return Math.min(params.amountCents, Math.round((params.amountCents * params.percent) / 100));
}
