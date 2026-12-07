// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { CardBrand } from './cardBrand';

// A saved card's face: the network's own tones, or a neutral one (the bank is never known: the BIN is never stored).
const BRAND_COLORS: Readonly<Record<CardBrand, readonly [string, string]>> = {
  visa: ['#1a1f71', '#2b3aa0'], mastercard: ['#252525', '#4b4b4b'], elo: ['#111111', '#3a3a3a'], amex: ['#1f6fb2', '#2e8bd6'], hipercard: ['#b3131b', '#d8323a'], diners: ['#0b4a8b', '#2a6fb5'],
};
const NEUTRAL: readonly [string, string] = ['#3d4a52', '#66757e'];

export function cardFaceOf(params: { readonly brand: CardBrand | undefined }): { readonly colors: readonly [string, string]; readonly ink: string } {
  return { colors: params.brand ? BRAND_COLORS[params.brand] : NEUTRAL, ink: '#ffffff' };
}
