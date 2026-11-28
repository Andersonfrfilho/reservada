// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { splitPills } from './pillSplit';

const PILLS = ['a', 'b', 'c', 'd', 'e', 'f'].map((label) => ({ icon: 'check', label: `Item ${label}` }));

describe('splitPills', () => {
  test('keeps maxVisible pills and summarises the rest for the +N tooltip', () => {
    const split = splitPills(PILLS, 4);
    expect(split.visible).toHaveLength(4);
    expect(split.hiddenCount).toBe(2);
    expect(split.hiddenSummary).toBe('Item e · Item f');
  });

  test('hides nothing when everything fits', () => {
    expect(splitPills(PILLS, 6)).toEqual({ visible: PILLS, hiddenCount: 0, hiddenSummary: '' });
  });
});
