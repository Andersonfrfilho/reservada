// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { computeReadingProgress, decideReveal } from './scrollReveal';

const BASE = { top: 900, bottom: 960, viewportHeight: 800, isIntersecting: false, isInitialPass: false };

describe('decideReveal', () => {
  test('an element above the viewport is shown instantly', () => {
    expect(decideReveal({ ...BASE, top: -400, bottom: -300 })).toBe('instant');
  });

  test('on the first pass, anything already in view is instant, anything below waits', () => {
    expect(decideReveal({ ...BASE, top: 300, bottom: 360, isInitialPass: true })).toBe('instant');
    expect(decideReveal({ ...BASE, isInitialPass: true })).toBe('wait');
  });

  test('scrolling into view animates once it intersects', () => {
    expect(decideReveal({ ...BASE, top: 700, bottom: 760, isIntersecting: true })).toBe('animate');
    expect(decideReveal(BASE)).toBe('wait');
  });
});

describe('computeReadingProgress', () => {
  test('0 at the start, 100 at the end, clamped outside', () => {
    expect(computeReadingProgress({ articleTop: 100, articleHeight: 3000, viewportHeight: 800 })).toBe(0);
    expect(computeReadingProgress({ articleTop: -1100, articleHeight: 3000, viewportHeight: 800 })).toBe(50);
    expect(computeReadingProgress({ articleTop: -2500, articleHeight: 3000, viewportHeight: 800 })).toBe(100);
  });

  test('an article shorter than the viewport has nothing to scroll', () => {
    expect(computeReadingProgress({ articleTop: 20, articleHeight: 500, viewportHeight: 800 })).toBe(0);
  });
});
