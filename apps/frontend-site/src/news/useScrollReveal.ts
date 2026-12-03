// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useLayoutEffect, type RefObject } from 'react';

import { decideReveal } from './scrollReveal';

const REVEAL_TARGET_SELECTOR = '.news-prose > *';
const READY_CLASS = 'is-reveal-ready';
// Threshold 0 with a shrunk bottom edge: a block taller than the screen still crosses it and is revealed.
const OBSERVER_OPTIONS = { threshold: 0, rootMargin: '0px 0px -12% 0px' } as const;

function showTarget(target: Element, mode: 'instant' | 'animate'): void {
  target.setAttribute('data-reveal', mode === 'instant' ? 'instant' : 'shown');
}

function revealInitialTargets(targets: readonly Element[]): Element[] {
  return targets.filter((target) => {
    const { top, bottom } = target.getBoundingClientRect();
    const decision = decideReveal({ top, bottom, viewportHeight: window.innerHeight, isIntersecting: false, isInitialPass: true });
    if (decision !== 'instant') return true;
    showTarget(target, 'instant');
    return false;
  });
}

function handleEntries(entries: readonly IntersectionObserverEntry[], observer: IntersectionObserver): void {
  for (const entry of entries) {
    const { top, bottom } = entry.boundingClientRect;
    const decision = decideReveal({ top, bottom, viewportHeight: window.innerHeight, isIntersecting: entry.isIntersecting, isInitialPass: false });
    if (decision === 'wait') continue;
    showTarget(entry.target, decision);
    observer.unobserve(entry.target);
  }
}

// Progressive enhancement: the hidden state only exists after this runs, and never under reduced motion.
export function useScrollReveal(articleRef: RefObject<HTMLElement | null>, resetKey: string): void {
  useLayoutEffect(() => {
    const article = articleRef.current;
    const isMotionAllowed = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!article || !isMotionAllowed || !('IntersectionObserver' in window)) return undefined;
    const targets = Array.from(article.querySelectorAll(REVEAL_TARGET_SELECTOR));
    for (const target of targets) target.setAttribute('data-reveal', 'pending');
    article.classList.add(READY_CLASS);
    const observer = new IntersectionObserver((entries) => handleEntries(entries, observer), OBSERVER_OPTIONS);
    for (const target of revealInitialTargets(targets)) observer.observe(target);
    return () => {
      observer.disconnect();
      article.classList.remove(READY_CLASS);
      for (const target of targets) target.removeAttribute('data-reveal');
    };
  }, [articleRef, resetKey]);
}
