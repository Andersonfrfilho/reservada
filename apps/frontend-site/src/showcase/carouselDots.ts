// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.

export interface CarouselDot {
  /** Photo this dot stands for. */
  readonly photoIndex: number;
  readonly isActive: boolean;
  /** Edge dot with more photos beyond it: drawn smaller to hint at the rest. */
  readonly isEdge: boolean;
}

/**
 * Sliding window of at most `maxDots` dots that follows the current photo, so the indicator
 * stays small however many photos there are (the "n/total" counter gives the exact position).
 */
export function buildCarouselDots(index: number, total: number, maxDots: number): readonly CarouselDot[] {
  if (total <= 0 || maxDots <= 0) return [];
  const count = Math.min(total, maxDots);
  const current = Math.min(Math.max(index, 0), total - 1);
  const start = Math.min(Math.max(current - Math.floor(count / 2), 0), total - count);
  return Array.from({ length: count }, (_, offset) => {
    const photoIndex = start + offset;
    const isEdge = total > count && ((offset === 0 && start > 0) || (offset === count - 1 && start + count < total));
    return { photoIndex, isActive: photoIndex === current, isEdge };
  });
}
