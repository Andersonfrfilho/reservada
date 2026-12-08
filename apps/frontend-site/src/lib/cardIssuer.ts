// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { CardBrand } from './cardBrand';

// The bank that issued the card, by the first six digits (the BIN), looked up only here, in the browser: the number never goes to a lookup service.
// Public lists of Brazilian BINs are incomplete and change; each entry needs a source. An unknown BIN shows the network's colors.
export type CardIssuer = { readonly name: string; readonly colors: readonly [string, string]; readonly ink: string };

const ISSUERS = {
  nubank: { name: 'Nubank', colors: ['#820ad1', '#4a0a78'], ink: '#ffffff' },
} as const satisfies Record<string, CardIssuer>;

// BIN → issuer. Source of each line: a public BIN listing checked on 2026-12-05.
const ISSUER_BY_BIN: Readonly<Record<string, keyof typeof ISSUERS>> = {
  '516230': 'nubank',
};

export function issuerOf(digits: string): CardIssuer | undefined {
  const key = ISSUER_BY_BIN[digits.slice(0, 6)];
  return key === undefined ? undefined : ISSUERS[key];
}

// The card's face when the bank is unknown: the network's own tones, or a neutral one.
const BRAND_COLORS: Readonly<Record<CardBrand, readonly [string, string]>> = {
  visa: ['#1a1f71', '#2b3aa0'], mastercard: ['#252525', '#4b4b4b'], elo: ['#111111', '#3a3a3a'], amex: ['#1f6fb2', '#2e8bd6'], hipercard: ['#b3131b', '#d8323a'], diners: ['#0b4a8b', '#2a6fb5'],
};
const NEUTRAL: readonly [string, string] = ['#3d4a52', '#66757e'];

export function cardFaceOf(params: { readonly brand: CardBrand | undefined; readonly issuer?: CardIssuer | undefined }): { readonly colors: readonly [string, string]; readonly ink: string } {
  if (params.issuer) return { colors: params.issuer.colors, ink: params.issuer.ink };
  return { colors: params.brand ? BRAND_COLORS[params.brand] : NEUTRAL, ink: '#ffffff' };
}
