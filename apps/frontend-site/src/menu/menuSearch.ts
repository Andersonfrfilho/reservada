// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { OfferMenuSection } from '../showcase/offer.types';

function normalize(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
}

// Sections keep only the dishes whose name or description contains every word typed (accents and case ignored); empty sections drop out.
export function filterMenuSections(params: { readonly sections: readonly OfferMenuSection[]; readonly query: string }): OfferMenuSection[] {
  const words = normalize(params.query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...params.sections];
  return params.sections
    .map((section) => ({ ...section, items: section.items.filter((dish) => words.every((word) => normalize(`${dish.name} ${dish.description}`).includes(word))) }))
    .filter((section) => section.items.length > 0);
}

export function toSectionAnchor(name: string): string {
  return `secao-${normalize(name).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
}
