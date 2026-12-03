// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { computeWordDelay, isWhitespace, splitIntoWordParts } from './typewriter';

describe('computeWordDelay', () => {
  test('a short paragraph types at the slowest pace', () => {
    expect(computeWordDelay({ wordCount: 10, isCatchingUp: false })).toBe(60);
  });

  test('a long paragraph spreads over about two seconds', () => {
    expect(computeWordDelay({ wordCount: 100, isCatchingUp: false })).toBe(22);
  });

  test('a very long paragraph never goes below the fastest pace', () => {
    expect(computeWordDelay({ wordCount: 1000, isCatchingUp: false })).toBe(18);
  });

  test('catching up types four times faster', () => {
    expect(computeWordDelay({ wordCount: 10, isCatchingUp: true })).toBe(15);
  });
});

describe('splitIntoWordParts', () => {
  test('keeps every character, words and spaces apart', () => {
    const text = '  Do mundo,\npara o  mundo. ';
    const parts = splitIntoWordParts(text);
    expect(parts.join('')).toBe(text);
    expect(parts.filter((part) => !isWhitespace(part))).toEqual(['Do', 'mundo,', 'para', 'o', 'mundo.']);
  });

  test('empty text has no parts', () => {
    expect(splitIntoWordParts('')).toEqual([]);
  });
});
