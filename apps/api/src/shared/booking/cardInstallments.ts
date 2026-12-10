// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Card installments, no interest to the guest (the company bears the gateway fee). Pure, shared by the API, the panel and the site (relative import).
export type InstallmentRules = { readonly cardMaxInstallments: number; readonly cardMinInstallmentCents: number };
export type InstallmentOption = { readonly count: number; readonly installmentCents: number; readonly totalCents: number };

// The most installments a charge can be split into: every installment at least the company's minimum, and never above the company's maximum. 1 when it does not split.
export function maxInstallmentsFor(params: { readonly totalCents: number } & InstallmentRules): number {
  if (params.totalCents <= 0 || params.cardMinInstallmentCents <= 0) return 1;
  return Math.max(1, Math.min(params.cardMaxInstallments, Math.floor(params.totalCents / params.cardMinInstallmentCents)));
}

// "1x" up to the maximum; the installment is the total divided, rounded UP to the cent in the label (the gateway splits the cents itself, the total never changes).
export function installmentOptionsOf(params: { readonly totalCents: number } & InstallmentRules): readonly InstallmentOption[] {
  const maximum = maxInstallmentsFor(params);
  return Array.from({ length: maximum }, (_, index) => ({ count: index + 1, installmentCents: Math.ceil(params.totalCents / (index + 1)), totalCents: params.totalCents }));
}

// A count the guest sends is honoured only when it is one of the options (never trust the browser).
export const isInstallmentCountAllowed = (params: { readonly count: number; readonly totalCents: number } & InstallmentRules): boolean =>
  Number.isInteger(params.count) && params.count >= 1 && params.count <= maxInstallmentsFor(params);
