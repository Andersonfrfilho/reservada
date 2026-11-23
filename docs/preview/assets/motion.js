// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function (global) {
  'use strict';

  const V = global.Veinha || (global.Veinha = {});
  const STAGGER_MS = 70;
  const MAX_STAGGER_MS = 420;
  const SCROLLED_THRESHOLD_PX = 24;
  const prefersReducedMotion = global.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let observer = null;

  document.documentElement.classList.add('js-motion');

  function revealNow(element) {
    element.classList.add('is-visible');
  }

  function createObserver() {
    if (prefersReducedMotion || !('IntersectionObserver' in global)) return null;
    return new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        revealNow(entry.target);
        observer.unobserve(entry.target);
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
  }

  function assignDelay(element, indexInGroup) {
    const explicit = element.getAttribute('data-reveal-delay');
    const delay = explicit === null ? Math.min(indexInGroup * STAGGER_MS, MAX_STAGGER_MS) : Number(explicit);
    element.style.setProperty('--reveal-delay', `${delay}ms`);
  }

  function observeReveals(root) {
    const scope = root ?? document;
    const groups = new Map();
    scope.querySelectorAll('[data-reveal]:not(.is-visible)').forEach((element) => {
      const parent = element.parentElement;
      const index = groups.get(parent) ?? 0;
      groups.set(parent, index + 1);
      assignDelay(element, index);
      if (observer) observer.observe(element);
      else revealNow(element);
    });
  }

  function trackScroll() {
    const header = document.querySelector('[data-shrink-on-scroll]');
    if (!header) return;
    const update = () => header.classList.toggle('is-scrolled', global.scrollY > SCROLLED_THRESHOLD_PX);
    global.addEventListener('scroll', update, { passive: true });
    update();
  }

  observer = createObserver();
  V.observeReveals = observeReveals;
  document.addEventListener('DOMContentLoaded', () => {
    observeReveals();
    trackScroll();
  });
}(window));
