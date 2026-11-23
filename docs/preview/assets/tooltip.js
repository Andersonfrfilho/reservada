// Copyright (c) 2026 Ada Technology — Reservada prototype. All rights reserved.
// One shared tooltip for every screen: declare with data-tip="text" (optional data-tip-pos="bottom").
(function () {
  'use strict';

  const SHOW_DELAY_MS = 300;
  const LONG_PRESS_MS = 450;
  const VIEWPORT_MARGIN = 8;
  const GAP = 8;
  const SCROLL_HIDE_PX = 24;
  const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex]';
  const RULES = [
    ['.chip.is-confirmed, .status-chip.is-confirmed, .ag-bar.is-confirmed', 'Sinal pago: reserva garantida'],
    ['.chip.is-pending, .status-chip.is-pending, .ag-bar.is-pending', 'Pré-reserva: aguardando o Pix do sinal'],
    ['.chip.is-blocked, .ag-bar.is-blocked', 'Bloqueio da equipe: a unidade sai da agenda'],
    ['.chip.is-event, .ag-bar.is-event', 'Evento na Sede'],
    ['.chip.is-expired', 'Pré-reserva expirou sem pagamento'],
    ['.status-chip.is-completed', 'Estadia concluída'],
    ['.status-chip.is-cancelled', 'Reserva cancelada'],
    ['.media-flag.is-illustrative, .mosaic-label.is-illustrative', 'Imagem de referência — fotos reais em breve'],
    ['.media-flag.is-common, .mosaic-label.is-common', 'Área comum, não faz parte da unidade'],
    ['.wa-alt', 'Prefere pelo WhatsApp? Fale com a equipe']
  ];
  const tip = document.createElement('div');
  tip.id = 'ada-tooltip';
  tip.className = 'ada-tooltip';
  tip.setAttribute('role', 'tooltip');
  tip.hidden = true;
  tip.innerHTML = '<span class="ada-tooltip-text"></span><i class="ada-tooltip-arrow" aria-hidden="true"></i>';
  let current = null;
  let showTimer = 0;
  let pressTimer = 0;
  let suppressNextClick = false;
  let shownAtScroll = 0;

  function prepare(root) {
    RULES.forEach(([selector, text]) => root.querySelectorAll?.(selector).forEach((node) => { if (!node.dataset.tip) node.dataset.tip = text; }));
    root.querySelectorAll?.('[title]').forEach((node) => {
      if (node.closest('svg') || node.tagName === 'IFRAME') return;
      node.dataset.tip = node.dataset.tip || node.getAttribute('title');
      node.removeAttribute('title');
    });
    root.querySelectorAll?.('[data-tip]').forEach((node) => {
      if (!node.matches(FOCUSABLE) && !node.closest('[aria-hidden="true"]')) node.tabIndex = 0;
    });
  }

  function place(target) {
    const rect = target.getBoundingClientRect();
    const box = tip.getBoundingClientRect();
    const wantsBottom = target.dataset.tipPos === 'bottom';
    const fitsTop = rect.top - box.height - GAP >= VIEWPORT_MARGIN;
    const fitsBottom = rect.bottom + box.height + GAP <= window.innerHeight - VIEWPORT_MARGIN;
    const below = wantsBottom ? fitsBottom || !fitsTop : !fitsTop && fitsBottom;
    const center = rect.left + rect.width / 2;
    const left = Math.min(Math.max(center - box.width / 2, VIEWPORT_MARGIN), window.innerWidth - box.width - VIEWPORT_MARGIN);
    const top = below ? rect.bottom + GAP : rect.top - box.height - GAP;
    tip.style.left = `${Math.round(left)}px`;
    tip.style.top = `${Math.round(top)}px`;
    tip.dataset.side = below ? 'bottom' : 'top';
    tip.style.setProperty('--arrow-x', `${Math.round(Math.min(Math.max(center - left, 12), box.width - 12))}px`);
  }

  function show(target) {
    clearTimeout(showTimer);
    if (!target.isConnected || !target.dataset.tip) return;
    current = target;
    tip.querySelector('.ada-tooltip-text').textContent = target.dataset.tip;
    tip.hidden = false;
    tip.classList.remove('is-visible');
    target.setAttribute('aria-describedby', tip.id);
    shownAtScroll = window.scrollY;
    place(target);
    requestAnimationFrame(() => tip.classList.add('is-visible'));
  }

  function hide() {
    clearTimeout(showTimer);
    clearTimeout(pressTimer);
    if (current) current.removeAttribute('aria-describedby');
    current = null;
    tip.hidden = true;
    tip.classList.remove('is-visible');
  }

  function hasOwnAction(node) {
    return node.matches('a[href], button, input, select, textarea, label') || Boolean(node.closest('a[href], button'));
  }

  function handlePointerOver(event) {
    if (event.pointerType === 'touch') return;
    const target = event.target.closest?.('[data-tip]');
    if (!target || target === current) return;
    clearTimeout(showTimer);
    showTimer = setTimeout(() => show(target), SHOW_DELAY_MS);
  }

  function handlePointerOut(event) {
    if (event.pointerType === 'touch') return;
    const target = event.target.closest?.('[data-tip]');
    if (target && !target.contains(event.relatedTarget)) hide();
  }

  function handlePointerDown(event) {
    suppressNextClick = false;
    const target = event.target.closest?.('[data-tip]');
    if (!target) return hide();
    if (event.pointerType !== 'touch') return undefined;
    clearTimeout(pressTimer);
    pressTimer = setTimeout(() => {
      suppressNextClick = true;
      show(target);
    }, LONG_PRESS_MS);
    return undefined;
  }

  function handleClick(event) {
    if (suppressNextClick) {
      suppressNextClick = false;
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const target = event.target.closest?.('[data-tip]');
    if (target && !hasOwnAction(target)) show(target);
  }

  function init() {
    document.body.append(tip);
    prepare(document);
    new MutationObserver((records) => records.forEach((record) => record.addedNodes.forEach((node) => {
      if (node.nodeType === 1 && node !== tip) prepare(node.parentElement ?? node);
    }))).observe(document.body, { childList: true, subtree: true });
    document.addEventListener('pointerover', handlePointerOver);
    document.addEventListener('pointerout', handlePointerOut);
    document.addEventListener('pointerdown', handlePointerDown, true);
    ['pointerup', 'pointercancel'].forEach((type) => document.addEventListener(type, () => clearTimeout(pressTimer), true));
    document.addEventListener('click', handleClick, true);
    document.addEventListener('focusin', (event) => {
      const target = event.target.closest?.('[data-tip]');
      if (target && target.matches(':focus-visible')) show(target);
    });
    document.addEventListener('focusout', hide);
    document.addEventListener('keydown', (event) => { if (event.key === 'Escape' && current) hide(); });
    window.addEventListener('scroll', () => {
      if (!current) return;
      if (Math.abs(window.scrollY - shownAtScroll) > SCROLL_HIDE_PX) hide();
      else place(current);
    }, { passive: true, capture: true });
    window.addEventListener('resize', hide);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
  window.AdaTooltip = { show, hide, prepare };
}());
