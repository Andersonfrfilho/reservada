// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function (global) {
  'use strict';

  const V = global.Veinha;
  const LIMITS = { adults: { min: 1, max: 12 }, children: { min: 0, max: 6 } };

  function buildStepper(kind, label, iconName, hint) {
    return `<div class="stepper-row"><span class="stepper-icon">${V.icon(iconName)}</span><div class="stepper-text"><strong id="${kind}Label">${label}</strong><small>${hint}</small></div><div class="stepper" role="group" aria-labelledby="${kind}Label"><button type="button" class="icon-button" data-step="${kind}:-1" aria-label="Menos ${label.toLowerCase()}">${V.icon('minus')}</button><output class="stepper-count" data-count="${kind}" aria-live="polite"></output><button type="button" class="icon-button" data-step="${kind}:1" aria-label="Mais ${label.toLowerCase()}">${V.icon('plus')}</button></div></div>`;
  }

  function createGuestsPicker(params) {
    const { root, onChange } = params;
    const trigger = root.querySelector('[data-trigger]');
    const valueNode = root.querySelector('[data-value]');
    const state = { adults: params.adults ?? 2, children: params.children ?? 0 };
    const popover = document.createElement('div');
    popover.className = 'popover guests-popover';
    popover.setAttribute('role', 'dialog');
    popover.setAttribute('aria-label', 'Escolher número de hóspedes');
    popover.hidden = true;
    popover.innerHTML = `${buildStepper('adults', 'Adultos', 'user', '13 anos ou mais')}${buildStepper('children', 'Crianças', 'baby', 'Até 12 anos')}<button type="button" class="btn btn-primary btn-small guests-done" data-close>Pronto</button>`;
    root.append(popover);
    V.trapFocus(popover);

    function paint() {
      valueNode.textContent = V.formatGuestsLabel(state.adults, state.children);
      popover.querySelector('[data-count="adults"]').textContent = String(state.adults);
      popover.querySelector('[data-count="children"]').textContent = String(state.children);
      ['adults', 'children'].forEach((kind) => {
        popover.querySelector(`[data-step="${kind}:-1"]`).disabled = state[kind] <= LIMITS[kind].min;
        popover.querySelector(`[data-step="${kind}:1"]`).disabled = state[kind] >= LIMITS[kind].max;
      });
    }

    function close(shouldRestoreFocus) {
      if (popover.hidden) return;
      popover.hidden = true;
      trigger.setAttribute('aria-expanded', 'false');
      if (shouldRestoreFocus) trigger.focus();
    }

    function open() {
      popover.hidden = false;
      trigger.setAttribute('aria-expanded', 'true');
      popover.querySelector('[data-step]:not(:disabled)').focus();
    }

    function applyStep(kind, delta) {
      const next = state[kind] + delta;
      if (next < LIMITS[kind].min || next > LIMITS[kind].max) return;
      state[kind] = next;
      paint();
      onChange({ adults: state.adults, children: state.children });
    }

    popover.addEventListener('click', (event) => {
      const step = event.target.closest('[data-step]');
      if (step) {
        const [kind, delta] = step.dataset.step.split(':');
        applyStep(kind, Number(delta));
        return;
      }
      if (event.target.closest('[data-close]')) close(true);
    });
    root.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !popover.hidden) {
        event.stopPropagation();
        close(true);
      }
    });
    document.addEventListener('mousedown', (event) => {
      if (!popover.hidden && !root.contains(event.target)) close(false);
    });
    trigger.addEventListener('click', () => (popover.hidden ? open() : close(true)));

    paint();
    function setGuests(adults, children) {
      Object.assign(state, { adults, children });
      paint();
    }

    return { getGuests: () => ({ adults: state.adults, children: state.children }), setGuests };
  }

  V.createGuestsPicker = createGuestsPicker;
}(window));
