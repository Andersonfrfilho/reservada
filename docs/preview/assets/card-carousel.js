// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function (global) {
  'use strict';

  const V = global.Veinha;

  function slideCount(track) {
    return track.children.length;
  }

  function currentIndex(track) {
    return Math.round(track.scrollLeft / Math.max(track.clientWidth, 1));
  }

  function dotIndexFor(index, total, dotCount) {
    if (total <= dotCount) return index;
    return Math.round((index * (dotCount - 1)) / (total - 1));
  }

  function paintCarousel(carousel) {
    const track = carousel.querySelector('[data-carousel-track]');
    const total = slideCount(track);
    const index = Math.min(currentIndex(track), total - 1);
    carousel.querySelector('[data-carousel-count]').textContent = `${index + 1}/${total}`;
    const dots = Array.from(carousel.querySelectorAll('.carousel-dots span'));
    const active = dotIndexFor(index, total, dots.length);
    dots.forEach((dot, dotIndex) => dot.classList.toggle('is-active', dotIndex === active));
    Array.from(track.children).forEach((slide, slideIndex) => slide.setAttribute('tabindex', slideIndex === index ? '0' : '-1'));
  }

  function stepCarousel(carousel, delta) {
    const track = carousel.querySelector('[data-carousel-track]');
    const total = slideCount(track);
    const target = (currentIndex(track) + delta + total) % total;
    track.scrollTo({ left: target * track.clientWidth, behavior: 'smooth' });
  }

  function handleClick(event) {
    const button = event.target.closest('[data-carousel-step]');
    if (!button) return;
    event.preventDefault();
    stepCarousel(button.closest('[data-carousel]'), Number(button.dataset.carouselStep));
  }

  function handleScroll(event) {
    const track = event.target;
    if (!(track instanceof Element) || !track.matches('[data-carousel-track]')) return;
    paintCarousel(track.closest('[data-carousel]'));
  }

  document.addEventListener('click', handleClick);
  document.addEventListener('scroll', handleScroll, { capture: true, passive: true });
  V.stepCarousel = stepCarousel;
}(window));
