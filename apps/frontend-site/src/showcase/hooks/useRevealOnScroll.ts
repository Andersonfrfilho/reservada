// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, type RefObject } from 'react';

const STAGGER_MS = 70;
const MAX_STAGGER_MS = 420;
const REVEAL_SELECTOR = '[data-reveal]:not(.is-visible):not([data-reveal-observed])';

// Port of docs/preview/assets/motion.js: [data-reveal] elements fade up when they enter the viewport, staggered
// by their position among siblings. A MutationObserver picks up cards rendered after the catalog loads.
export function useRevealOnScroll(rootRef: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const root = rootRef.current;
    if (root === null) return undefined;
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const intersection = prefersReducedMotion || !('IntersectionObserver' in window) ? undefined : new IntersectionObserver((entries) => {
      entries.filter((entry) => entry.isIntersecting).forEach((entry) => {
        entry.target.classList.add('is-visible');
        intersection?.unobserve(entry.target);
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });

    function observeNew(): void {
      const indexByParent = new Map<Element | null, number>();
      root?.querySelectorAll<HTMLElement>(REVEAL_SELECTOR).forEach((element) => {
        const index = indexByParent.get(element.parentElement) ?? 0;
        indexByParent.set(element.parentElement, index + 1);
        element.style.setProperty('--reveal-delay', `${Math.min(index * STAGGER_MS, MAX_STAGGER_MS)}ms`);
        element.setAttribute('data-reveal-observed', '');
        if (intersection === undefined) element.classList.add('is-visible');
        else intersection.observe(element);
      });
    }

    observeNew();
    const mutations = new MutationObserver(observeNew);
    mutations.observe(root, { childList: true, subtree: true });
    return () => {
      mutations.disconnect();
      intersection?.disconnect();
    };
  }, [rootRef]);
}
