// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { linesWithSides, SidesWithoutDishError } from '@/modules/catalog/advanceOrders.service';
import { orderTotalCents, readIncludedSides, readIsSoldWithDish } from '@/shared/booking/menuSides';

const DISH = { menuItemId: 'dish', name: 'Costela', note: '', quantity: 1, unitPriceCents: 17_900, includedSides: 3, isSoldWithDish: false };
const SIDE = { menuItemId: 'side', name: 'Mandioca', note: '', quantity: 1, unitPriceCents: 2_800, includedSides: 0, isSoldWithDish: true };
const DRINK = { menuItemId: 'drink', name: 'Suco', note: '', quantity: 1, unitPriceCents: 1_900, includedSides: 0, isSoldWithDish: false };

describe('sides only come with a dish', () => {
  test('the sides a dish includes are free; the extra ones keep their price', () => {
    expect(orderTotalCents([DISH, { ...SIDE, quantity: 5 }])).toBe(17_900 + 2 * 2_800);
    expect(orderTotalCents([{ ...DISH, quantity: 2 }, { ...SIDE, quantity: 6 }])).toBe(2 * 17_900);
  });

  test('stored lines split the included and the extra sides', () => {
    const lines = linesWithSides([DISH, { ...SIDE, quantity: 4 }]);
    expect(lines.map((line) => [line.name, line.unitPriceCents, line.quantity])).toEqual([
      ['Costela', 17_900, 1], ['Mandioca (incluso no prato)', 0, 3], ['Mandioca', 2_800, 1],
    ]);
  });

  test('a side without a dish that includes sides is refused, even with a drink', () => {
    expect(() => linesWithSides([SIDE])).toThrow(SidesWithoutDishError);
    expect(() => linesWithSides([DRINK, SIDE])).toThrow(SidesWithoutDishError);
    expect(linesWithSides([DRINK])).toHaveLength(1);
  });

  test('the attributes read numbers and the text the generic editor stores', () => {
    expect(readIncludedSides({ includedSides: 3 })).toBe(3);
    expect(readIncludedSides({ includedSides: '6' })).toBe(6);
    expect(readIncludedSides({ includedSides: -1 })).toBe(0);
    expect(readIncludedSides(undefined)).toBe(0);
    expect(readIsSoldWithDish({ isSoldWithDish: true })).toBe(true);
    expect(readIsSoldWithDish({ isSoldWithDish: 'sim' })).toBe(true);
    expect(readIsSoldWithDish({})).toBe(false);
  });
});
