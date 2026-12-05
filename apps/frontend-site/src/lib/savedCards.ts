// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { SavedCard } from '../api/publicApi';
import { CARD_BRAND_LABEL, type CardBrand } from './cardBrand';
import { cardFaceOf } from './cardIssuer';

const KNOWN_BRANDS = new Set<string>(Object.keys(CARD_BRAND_LABEL));
const OTHER_BRAND_LABEL: Readonly<Record<string, string>> = { jcb: 'JCB', discover: 'Discover' };
const DEFAULT_LABEL = 'Cartão';

const brandOf = (brand: string): CardBrand | undefined => (KNOWN_BRANDS.has(brand) ? (brand as CardBrand) : undefined);

// What a saved card shows: the network's name and the same colours the typed card had (no bank: the BIN is never stored).
export function savedCardLabelOf(card: Pick<SavedCard, 'brand'>): string {
  const known = brandOf(card.brand);
  return known === undefined ? OTHER_BRAND_LABEL[card.brand] ?? DEFAULT_LABEL : CARD_BRAND_LABEL[known];
}

export function savedCardFaceOf(card: Pick<SavedCard, 'brand'>): { readonly colors: readonly [string, string]; readonly ink: string } {
  return cardFaceOf({ brand: brandOf(card.brand), issuer: undefined });
}

export const savedCardExpiryOf = (card: Pick<SavedCard, 'expiryMonth' | 'expiryYear'>): { readonly month: string; readonly year: string } | undefined =>
  card.expiryMonth < 1 ? undefined : { month: String(card.expiryMonth).padStart(2, '0'), year: String(card.expiryYear).slice(-2) };

// The card the next purchase starts with: the default one, otherwise the first that has not expired.
export function preselectedCardOf(cards: readonly SavedCard[]): SavedCard | undefined {
  const usable = cards.filter((card) => !card.isExpired);
  return usable.find((card) => card.isDefault) ?? usable[0];
}
