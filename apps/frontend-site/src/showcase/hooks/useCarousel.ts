// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState, type RefObject } from 'react';

export type CarouselState = { readonly index: number; readonly step: (delta: number) => void };

// Port of docs/preview/assets/card-carousel.js: a scroll-snap track, the counter follows the visible slide.
export function useCarousel(trackRef: RefObject<HTMLDivElement | null>, total: number): CarouselState {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    const track = trackRef.current;
    if (track === null) return undefined;
    const handleScroll = (): void => setIndex(Math.round(track.scrollLeft / Math.max(track.clientWidth, 1)));
    track.addEventListener('scroll', handleScroll, { passive: true });
    return () => track.removeEventListener('scroll', handleScroll);
  }, [trackRef]);

  function step(delta: number): void {
    const track = trackRef.current;
    if (track === null) return;
    const target = (index + delta + total) % total;
    track.scrollTo({ left: target * track.clientWidth, behavior: 'smooth' });
  }

  return { index, step };
}
