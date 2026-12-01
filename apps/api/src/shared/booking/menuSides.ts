// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Dishes that include side dishes, and side dishes that are only sold with a dish. Pure: used by the API, the panel and the site.

export const MAXIMUM_INCLUDED_SIDES = 20;

const TRUE_WORDS = new Set(['true', 'sim', 'yes', '1']);

// How many side dishes the dish includes (attributes.includedSides); 0 = none. Accepts the number or its text (generic attribute editor).
export function readIncludedSides(attributes: Readonly<Record<string, unknown>> | null | undefined): number {
  const raw = attributes?.['includedSides'];
  const value = typeof raw === 'string' ? Number(raw.trim()) : raw;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) return 0;
  return Math.min(value, MAXIMUM_INCLUDED_SIDES);
}

// A side dish (attributes.isSoldWithDish): never sold on its own, only with a dish that includes sides.
export function readIsSoldWithDish(attributes: Readonly<Record<string, unknown>> | null | undefined): boolean {
  const raw = attributes?.['isSoldWithDish'];
  if (typeof raw === 'boolean') return raw;
  return typeof raw === 'string' && TRUE_WORDS.has(raw.trim().toLowerCase());
}

export type SideOrderLine = {
  readonly quantity: number;
  readonly unitPriceCents: number;
  readonly includedSides: number;
  readonly isSoldWithDish: boolean;
};

export type SidesAllowance = {
  readonly includedSides: number;
  readonly chosenSides: number;
  readonly hasSidesWithoutDish: boolean;
};

// The sides the dishes of an order include, and how many sides were chosen; a side without a dish that includes sides is refused.
export function sidesAllowanceOf(lines: readonly SideOrderLine[]): SidesAllowance {
  const includedSides = lines.reduce((sum, line) => sum + (line.isSoldWithDish ? 0 : line.includedSides * line.quantity), 0);
  const chosenSides = lines.reduce((sum, line) => sum + (line.isSoldWithDish ? line.quantity : 0), 0);
  return { includedSides, chosenSides, hasSidesWithoutDish: chosenSides > 0 && includedSides === 0 };
}

// Each line with the part the dishes include (free) and the extra part (its price), in order: the first sides are the included ones.
export function splitSideLines<TLine extends SideOrderLine>(lines: readonly TLine[]): { readonly line: TLine; readonly includedQuantity: number; readonly extraQuantity: number }[] {
  let freeLeft = sidesAllowanceOf(lines).includedSides;
  return lines.map((line) => {
    if (!line.isSoldWithDish) return { line, includedQuantity: 0, extraQuantity: line.quantity };
    const includedQuantity = Math.min(freeLeft, line.quantity);
    freeLeft -= includedQuantity;
    return { line, includedQuantity, extraQuantity: line.quantity - includedQuantity };
  });
}

// Total of an order with the sides rule applied: included sides cost nothing, extras cost their price.
export function orderTotalCents(lines: readonly SideOrderLine[]): number {
  return splitSideLines(lines).reduce((sum, part) => sum + part.extraQuantity * part.line.unitPriceCents, 0);
}
