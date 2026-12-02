// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { t } from '../i18n/messages';
import { formatBrl } from './buildOffers';

type SideAwareItem = { readonly priceCents: number; readonly includedSides?: number; readonly isSoldWithDish?: boolean };

export type SectionNotes = { readonly intro?: string; readonly footer?: string };

// The notes a menu section gets from its dishes: "choose your dish and N sides" when every dish includes the same number of sides,
// and "extra side: R$ X each, only with a dish" closing a section of sides (no price when the sides cost different amounts).
export function sectionNotesOf(items: readonly SideAwareItem[]): SectionNotes {
  if (items.length === 0) return {};
  const included = new Set(items.map((item) => item.includedSides ?? 0));
  const [count] = [...included];
  if (included.size === 1 && count !== undefined && count > 0) return { intro: t('common.menuSides.includedIntro', { count }) };
  if (!items.every((item) => item.isSoldWithDish === true)) return {};
  const prices = new Set(items.map((item) => item.priceCents));
  const [price] = [...prices];
  return { footer: prices.size === 1 && price !== undefined && price > 0 ? t('common.menuSides.extraFooter', { price: formatBrl(price) }) : t('common.menuSides.extraFooterNoPrice') };
}
