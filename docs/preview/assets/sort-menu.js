// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
// Accessible single-select menu (button + listbox) used instead of the native <select>.
(function (global) {
  'use strict';

  const V = global.Veinha;

  function createSortMenu(params) {
    const { root, label, options, value, onChange } = params;
    const state = { value, activeIndex: Math.max(0, options.findIndex((option) => option.id === value)) };
    const listId = `${root.id || 'sort'}-list`;
    root.classList.add('sort-menu');
    root.innerHTML = `<button type="button" class="sort-trigger" aria-haspopup="listbox" aria-expanded="false" aria-controls="${listId}">${V.icon('refresh')}<span>${label}: <strong data-sort-label></strong></span>${V.icon('chevron-down')}</button><ul class="sort-list" id="${listId}" role="listbox" tabindex="-1" aria-label="${label}" hidden>${options.map((option, index) => `<li role="option" id="${listId}-${index}" data-value="${option.id}">${V.icon('check')}<span>${option.label}</span></li>`).join('')}</ul>`;
    const trigger = root.querySelector('.sort-trigger');
    const list = root.querySelector('.sort-list');

    function paint() {
      const current = options.find((option) => option.id === state.value);
      root.querySelector('[data-sort-label]').textContent = current.label;
      list.querySelectorAll('[role="option"]').forEach((item, index) => {
        item.setAttribute('aria-selected', String(item.dataset.value === state.value));
        item.classList.toggle('is-active', index === state.activeIndex);
      });
      list.setAttribute('aria-activedescendant', `${listId}-${state.activeIndex}`);
    }

    function open() {
      list.hidden = false;
      trigger.setAttribute('aria-expanded', 'true');
      state.activeIndex = Math.max(0, options.findIndex((option) => option.id === state.value));
      paint();
      list.focus();
    }

    function close(shouldFocus) {
      if (list.hidden) return;
      list.hidden = true;
      trigger.setAttribute('aria-expanded', 'false');
      if (shouldFocus) trigger.focus();
    }

    function choose(index) {
      state.value = options[index].id;
      paint();
      close(true);
      onChange(state.value);
    }

    trigger.addEventListener('click', () => (list.hidden ? open() : close(true)));
    trigger.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        open();
      }
    });
    list.addEventListener('click', (event) => {
      const item = event.target.closest('[role="option"]');
      if (item) choose(options.findIndex((option) => option.id === item.dataset.value));
    });
    list.addEventListener('keydown', (event) => {
      const steps = { ArrowDown: 1, ArrowUp: -1 };
      if (event.key in steps) {
        event.preventDefault();
        state.activeIndex = (state.activeIndex + steps[event.key] + options.length) % options.length;
        paint();
      } else if (event.key === 'Home' || event.key === 'End') {
        event.preventDefault();
        state.activeIndex = event.key === 'Home' ? 0 : options.length - 1;
        paint();
      } else if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        choose(state.activeIndex);
      } else if (event.key === 'Escape' || event.key === 'Tab') close(event.key === 'Escape');
    });
    document.addEventListener('mousedown', (event) => { if (!root.contains(event.target)) close(false); });
    paint();
    return { setValue: (next) => { state.value = next; paint(); } };
  }

  V.createSortMenu = createSortMenu;
}(window));
