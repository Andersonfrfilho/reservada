// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { buildCarouselDots } from './carouselDots';

const active = (dots: ReturnType<typeof buildCarouselDots>): number => dots.findIndex((dot) => dot.isActive);

describe('buildCarouselDots', () => {
  test('few photos: one dot each, no edges', () => {
    const dots = buildCarouselDots(1, 3, 5);
    expect(dots.map((dot) => dot.photoIndex)).toEqual([0, 1, 2]);
    expect(dots.some((dot) => dot.isEdge)).toBe(false);
    expect(active(dots)).toBe(1);
  });

  test('many photos: window never exceeds the max and always contains the current photo', () => {
    for (let index = 0; index < 24; index += 1) {
      const dots = buildCarouselDots(index, 24, 5);
      expect(dots).toHaveLength(5);
      expect(dots.filter((dot) => dot.isActive)).toHaveLength(1);
      expect(dots.find((dot) => dot.isActive)?.photoIndex).toBe(index);
    }
  });

  test('window follows the photo and marks edges only when more photos exist beyond', () => {
    const start = buildCarouselDots(0, 24, 5);
    expect(start.map((dot) => dot.isEdge)).toEqual([false, false, false, false, true]);
    const middle = buildCarouselDots(12, 24, 5);
    expect(middle.map((dot) => dot.photoIndex)).toEqual([10, 11, 12, 13, 14]);
    expect(middle[0]?.isEdge && middle[4]?.isEdge).toBe(true);
    const end = buildCarouselDots(23, 24, 5);
    expect(end.map((dot) => dot.isEdge)).toEqual([true, false, false, false, false]);
  });

  test('out-of-range index is clamped and empty input gives no dots', () => {
    expect(active(buildCarouselDots(99, 10, 5))).toBe(4);
    expect(buildCarouselDots(0, 0, 5)).toEqual([]);
  });
});
