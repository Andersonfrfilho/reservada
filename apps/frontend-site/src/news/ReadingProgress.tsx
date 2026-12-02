// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useRef, type ReactNode, type RefObject } from 'react';

import { computeReadingProgress } from './scrollReveal';

type ReadingProgressProps = { readonly articleRef: RefObject<HTMLElement | null> };

// Decorative (aria-hidden): a progressbar that changes on every scroll tick would flood screen readers, and the browser already announces the scroll position.
export function ReadingProgress({ articleRef }: ReadingProgressProps): ReactNode {
  const barRef = useRef<HTMLProgressElement>(null);
  useEffect(() => {
    let frame = 0;
    const update = (): void => {
      frame = 0;
      const article = articleRef.current;
      const bar = barRef.current;
      if (!article || !bar) return;
      const { top, height } = article.getBoundingClientRect();
      bar.value = computeReadingProgress({ articleTop: top, articleHeight: height, viewportHeight: window.innerHeight });
    };
    const schedule = (): void => { if (frame === 0) frame = window.requestAnimationFrame(update); };
    update();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      window.cancelAnimationFrame(frame);
    };
  }, [articleRef]);
  return <progress ref={barRef} className="news-progress" max={100} defaultValue={0} aria-hidden="true" />;
}
