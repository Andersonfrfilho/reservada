// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
(function (global) {
  'use strict';

  const V = global.Veinha;
  const WEEKDAY_ABBREVIATIONS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const WEEKDAY_NAMES = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
  const MONTH_ABBREVIATIONS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const MONTH_NAMES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  let scrollLocks = 0;

  function pluralize(count, singular, plural) {
    return `${count} ${count === 1 ? singular : plural}`;
  }

  function formatDayMonth(date) {
    return `${WEEKDAY_ABBREVIATIONS[date.getDay()]}, ${date.getDate()} ${MONTH_ABBREVIATIONS[date.getMonth()]}`;
  }

  function formatRangeLabel(checkIn, checkOut) {
    if (!checkIn) return '';
    if (!checkOut) return `${formatDayMonth(checkIn)} → saída`;
    const nights = V.diffInDays(checkIn, checkOut);
    return `${formatDayMonth(checkIn)} → ${formatDayMonth(checkOut)} · ${pluralize(nights, 'noite', 'noites')}`;
  }

  function formatGuestsLabel(adults, children) {
    const adultsLabel = pluralize(adults, 'adulto', 'adultos');
    return children === 0 ? adultsLabel : `${adultsLabel} · ${pluralize(children, 'criança', 'crianças')}`;
  }

  function formatFullDate(date) {
    return `${WEEKDAY_NAMES[date.getDay()]}, ${date.getDate()} de ${MONTH_NAMES[date.getMonth()]} de ${date.getFullYear()}`;
  }

  function formatPhone(value) {
    const clean = value.replace(/\D/g, '').slice(0, 11);
    if (clean.length <= 2) return clean;
    const head = `(${clean.slice(0, 2)}) `;
    if (clean.length <= 7) return head + clean.slice(2);
    return `${head}${clean.slice(2, clean.length - 4)}-${clean.slice(-4)}`;
  }

  function isTypedInside(container, node) {
    return container.contains(node);
  }

  function trapFocus(container) {
    function handleKeydown(event) {
      if (event.key !== 'Tab') return;
      const items = Array.from(container.querySelectorAll(FOCUSABLE)).filter((item) => item.offsetParent !== null);
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && (document.activeElement === first || !isTypedInside(container, document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
    container.addEventListener('keydown', handleKeydown);
    return () => container.removeEventListener('keydown', handleKeydown);
  }

  function lockScroll() {
    scrollLocks += 1;
    document.documentElement.classList.add('is-scroll-locked');
  }

  function unlockScroll() {
    scrollLocks = Math.max(0, scrollLocks - 1);
    if (scrollLocks === 0) document.documentElement.classList.remove('is-scroll-locked');
  }

  function showToast(message) {
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.setAttribute('role', 'status');
    toast.innerHTML = `${V.icon('check-circle')}<span>${V.escapeHtml(message)}</span>`;
    document.body.append(toast);
    setTimeout(() => toast.remove(), 3200);
  }

  V.pluralize = pluralize;
  V.formatRangeLabel = formatRangeLabel;
  V.formatGuestsLabel = formatGuestsLabel;
  V.formatFullDate = formatFullDate;
  V.formatDayMonth = formatDayMonth;
  V.MONTH_NAMES = MONTH_NAMES;
  V.formatPhone = formatPhone;
  V.trapFocus = trapFocus;
  V.lockScroll = lockScroll;
  V.unlockScroll = unlockScroll;
  V.showToast = showToast;
}(window));
