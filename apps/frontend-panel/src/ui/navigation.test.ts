// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { countHiddenBadges, describeMoreButton } from './navigation';

describe('mobile "Mais" badge', () => {
  const items = [{ to: '/inicio' }, { to: '/novidades', badge: 5 }];

  test('counts the pending items that are not in the bar', () => {
    expect(countHiddenBadges({ items, barEntries: [{ to: '/inicio' }] })).toBe(5);
  });

  test('ignores an item already shown in the bar', () => {
    expect(countHiddenBadges({ items, barEntries: [{ to: '/novidades' }] })).toBe(0);
  });

  test('names the pending count for assistive technology', () => {
    expect(describeMoreButton(0)).toBe('Mais');
    expect(describeMoreButton(1)).toBe('Mais, 1 pendência');
    expect(describeMoreButton(5)).toBe('Mais, 5 pendências');
  });
});
