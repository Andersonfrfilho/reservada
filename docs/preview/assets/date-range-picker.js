// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function (global) {
  'use strict';

  const V = global.Veinha;
  const M = V.dateRangeMarkup;
  const WIDE_QUERY = '(min-width: 860px)';
  const KEY_STEPS = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

  function createDateRangePicker(params) {
    const { root, onChange } = params;
    const trigger = root.querySelector('[data-trigger]');
    const valueNode = root.querySelector('[data-value]');
    const wide = global.matchMedia(WIDE_QUERY);
    const popover = document.createElement('div');
    popover.className = 'popover date-popover';
    popover.setAttribute('role', 'dialog');
    popover.setAttribute('aria-label', 'Escolher datas de entrada e saída');
    popover.hidden = true;
    const scrim = document.createElement('div');
    scrim.className = 'popover-scrim';
    scrim.hidden = true;
    root.append(scrim, popover);
    V.trapFocus(popover);

    const state = { checkIn: params.checkIn ?? null, checkOut: params.checkOut ?? null, hover: null, viewMonth: null, focusDate: null, editing: 'in', picks: [] };
    const monthCount = () => (wide.matches ? 2 : 1);

    function updateTrigger() {
      valueNode.textContent = state.checkIn ? V.formatRangeLabel(state.checkIn, state.checkOut) : 'Escolha as datas';
      valueNode.classList.toggle('is-placeholder', !state.checkIn);
    }

    function isSameDay(first, second) {
      return Boolean(first && second) && V.diffInDays(first, second) === 0;
    }

    function bandFor(date, end) {
      if (!state.checkIn || !end) return '';
      const startsRow = date.getDay() === 0 || date.getDate() === 1;
      const endsRow = date.getDay() === 6 || V.addDays(date, 1).getDate() === 1;
      if (date > state.checkIn && date < end) return `mid${startsRow ? ' cap-left' : ''}${endsRow ? ' cap-right' : ''}`;
      if (isSameDay(date, state.checkIn) && !endsRow) return 'start';
      if (isSameDay(date, end) && !startsRow) return 'end';
      return '';
    }

    function paintDay(button, end) {
      const date = V.parseISO(button.dataset.iso);
      const isStart = isSameDay(date, state.checkIn);
      const isEnd = isSameDay(date, state.checkOut);
      const isPreviewEnd = !state.checkOut && Boolean(state.hover && state.checkIn) && isSameDay(date, state.hover) && date > state.checkIn;
      button.classList.toggle('is-start', isStart);
      button.classList.toggle('is-end', isEnd);
      button.dataset.band = bandFor(date, end);
      button.classList.toggle('is-preview', !state.checkOut && Boolean(end));
      button.classList.toggle('is-preview-end', isPreviewEnd);
      if (isPreviewEnd) button.dataset.nights = V.pluralize(V.diffInDays(state.checkIn, date), 'noite', 'noites');
      else delete button.dataset.nights;
      button.setAttribute('aria-pressed', String(isStart || isEnd));
      button.tabIndex = V.diffInDays(date, state.focusDate) === 0 ? 0 : -1;
    }

    function paintHead() {
      const values = { in: state.checkIn, out: state.checkOut };
      popover.querySelectorAll('.range-tab').forEach((tab) => {
        const edge = tab.dataset.edge;
        tab.classList.toggle('is-active', state.editing === edge);
        tab.disabled = edge === 'out' && !state.checkIn;
        popover.querySelector(`[data-edge-value="${edge}"]`).textContent = values[edge] ? V.formatDayMonth(values[edge]) : 'Escolher';
      });
      const isComplete = Boolean(state.checkIn && state.checkOut);
      popover.querySelector('[data-summary]').textContent = isComplete ? V.pluralize(V.diffInDays(state.checkIn, state.checkOut), 'noite', 'noites') : (state.checkIn ? 'Agora a saída' : 'Toque na entrada');
      popover.querySelector('[data-close]').disabled = !isComplete;
      popover.querySelectorAll('.quick-pick').forEach((chip) => {
        const pick = state.picks[Number(chip.dataset.pick)];
        const isSelected = isComplete && V.diffInDays(pick.checkIn, state.checkIn) === 0 && V.diffInDays(pick.checkOut, state.checkOut) === 0;
        chip.setAttribute('aria-pressed', String(isSelected));
      });
    }

    function paint() {
      const end = state.checkOut ?? (state.hover && state.hover > state.checkIn ? state.hover : null);
      popover.querySelectorAll('.day').forEach((button) => paintDay(button, end));
      paintHead();
    }

    function render() {
      popover.innerHTML = M.buildPopoverHtml({ viewMonth: state.viewMonth, monthCount: monthCount(), picks: state.picks });
      paint();
    }

    function focusDay() {
      const button = popover.querySelector(`[data-iso="${V.toISO(state.focusDate)}"]`);
      if (button) button.focus();
    }

    function open() {
      state.picks = M.listQuickPicks();
      state.focusDate = state.checkIn ?? V.today;
      state.viewMonth = M.startOfMonth(state.focusDate);
      state.hover = null;
      state.editing = 'in';
      render();
      popover.hidden = false;
      scrim.hidden = false;
      popover.setAttribute('aria-modal', String(!wide.matches));
      trigger.setAttribute('aria-expanded', 'true');
      if (!wide.matches) V.lockScroll();
      focusDay();
    }

    function close(shouldRestoreFocus) {
      if (popover.hidden) return;
      popover.hidden = true;
      scrim.hidden = true;
      trigger.setAttribute('aria-expanded', 'false');
      if (!wide.matches) V.unlockScroll();
      if (shouldRestoreFocus) trigger.focus();
    }

    function commit(range) {
      state.checkIn = range.checkIn;
      state.checkOut = range.checkOut;
      state.hover = null;
      state.editing = 'in';
      paint();
      updateTrigger();
      onChange({ checkIn: state.checkIn, checkOut: state.checkOut });
      setTimeout(() => close(true), 260);
    }

    function selectDate(date) {
      state.focusDate = date;
      if (state.editing === 'out' && state.checkIn && date > state.checkIn) return commit({ checkIn: state.checkIn, checkOut: date });
      state.checkIn = date;
      state.checkOut = null;
      state.editing = 'out';
      paint();
      updateTrigger();
    }

    function applyPick(pick) {
      state.focusDate = pick.checkIn;
      state.viewMonth = M.startOfMonth(pick.checkIn);
      render();
      commit(pick);
    }

    function moveFocus(days) {
      let next = V.addDays(state.focusDate, days);
      if (next < V.today) next = V.today;
      state.focusDate = next;
      const lastVisible = M.addMonths(state.viewMonth, monthCount());
      if (next < state.viewMonth || next >= lastVisible) {
        state.viewMonth = M.startOfMonth(next);
        render();
      } else {
        paint();
      }
      focusDay();
    }

    function handleClick(event) {
      const day = event.target.closest('.day');
      if (day) return selectDate(V.parseISO(day.dataset.iso));
      const pick = event.target.closest('[data-pick]');
      if (pick) return applyPick(state.picks[Number(pick.dataset.pick)]);
      const tab = event.target.closest('[data-edge]');
      if (tab) {
        state.editing = tab.dataset.edge;
        return paint();
      }
      const nav = event.target.closest('[data-nav]');
      if (nav) {
        state.viewMonth = M.addMonths(state.viewMonth, Number(nav.dataset.nav));
        render();
        const again = popover.querySelector(`[data-nav="${nav.dataset.nav}"]`);
        return again && !again.disabled ? again.focus() : undefined;
      }
      if (event.target.closest('[data-clear]')) {
        Object.assign(state, { checkIn: null, checkOut: null, hover: null, editing: 'in' });
        paint();
        return updateTrigger();
      }
      if (event.target.closest('[data-close]')) close(true);
    }

    popover.addEventListener('click', handleClick);
    popover.addEventListener('mouseover', (event) => {
      const day = event.target.closest('.day');
      if (!day || state.editing !== 'out' || !state.checkIn) return;
      state.hover = V.parseISO(day.dataset.iso);
      paint();
    });
    popover.addEventListener('keydown', (event) => {
      if (!event.target.classList.contains('day') || !(event.key in KEY_STEPS)) return;
      event.preventDefault();
      moveFocus(KEY_STEPS[event.key]);
    });
    root.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !popover.hidden) {
        event.stopPropagation();
        close(true);
      }
    });
    scrim.addEventListener('click', () => close(true));
    document.addEventListener('mousedown', (event) => {
      if (!popover.hidden && wide.matches && !root.contains(event.target)) close(false);
    });
    trigger.addEventListener('click', () => (popover.hidden ? open() : close(true)));

    updateTrigger();
    function clear() {
      Object.assign(state, { checkIn: null, checkOut: null, hover: null, editing: 'in' });
      updateTrigger();
    }

    return { getRange: () => ({ checkIn: state.checkIn, checkOut: state.checkOut }), open, clear };
  }

  V.createDateRangePicker = createDateRangePicker;
}(window));
