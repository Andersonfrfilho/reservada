// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { t } from '../i18n/messages';

// One shared tooltip: declare data-tip="text" (optional data-tip-pos="bottom"); hover, focus and touch tap show it.
const SHOW_DELAY_MS = 300;
const VIEWPORT_MARGIN = 8;
const GAP = 8;
const SCROLL_HIDE_PX = 24;
// The pointer crosses the gap between the element and the tip without closing it (WCAG 1.4.13: the tip stays while the pointer is over it).
const HOVER_HIDE_DELAY_MS = 150;
const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex]';
const TIP_SELECTOR = '[data-tip]';
// Message keys, not texts: they are translated when the tips are applied, never at import time.
const DEFAULT_TIPS: readonly (readonly [string, string])[] = [
  ['.media-flag.is-common, .mosaic-label.is-common', 'site.tooltips.commonArea'],
  ['.media-flag:not(.is-common), .mosaic-label:not(.is-common)', 'site.tooltips.dishPhoto'],
  ['.carousel-dots', 'site.tooltips.carouselDots'],
  ['.ann-badge', 'site.tooltips.announcementBadge'],
  ['.status-chip', 'site.tooltips.statusChip'],
  ['.filter-pill', 'site.tooltips.filterPill'],
  ['.active-chip', 'site.tooltips.activeChip'],
];

function elementTarget(event: Event): HTMLElement | undefined {
  const node = event.target;
  if (!(node instanceof Element)) return undefined;
  return node.closest<HTMLElement>(TIP_SELECTOR) ?? undefined;
}

function prepare(root: ParentNode): void {
  for (const [selector, messageKey] of DEFAULT_TIPS) {
    root.querySelectorAll<HTMLElement>(selector).forEach((node) => { if (node.dataset['tip'] === undefined) node.dataset['tip'] = t(messageKey); });
  }
  root.querySelectorAll<HTMLElement>('[title]').forEach((node) => {
    if (node.closest('svg') !== null || node.tagName === 'IFRAME') return;
    node.dataset['tip'] ??= node.getAttribute('title') ?? '';
    node.removeAttribute('title');
  });
  root.querySelectorAll<HTMLElement>(TIP_SELECTOR).forEach((node) => {
    if (!node.matches(FOCUSABLE) && node.closest('[aria-hidden="true"]') === null) node.tabIndex = 0;
    // Read on focus by screen readers before the popup exists; an element with its own description (TipTarget) keeps it.
    if (!node.hasAttribute('aria-describedby') && node.dataset['tip']) node.setAttribute('aria-description', node.dataset['tip']);
  });
}

export function startTooltips(): () => void {
  const tip = document.createElement('div');
  tip.id = 'ada-tooltip';
  tip.className = 'ada-tooltip';
  tip.setAttribute('role', 'tooltip');
  tip.hidden = true;
  // Focusable by script only: a press on the tip's text moves focus into it instead of closing it.
  tip.tabIndex = -1;
  tip.innerHTML = '<span class="ada-tooltip-text"></span><i class="ada-tooltip-arrow" aria-hidden="true"></i>';
  document.body.append(tip);
  const tipText = tip.querySelector<HTMLElement>('.ada-tooltip-text');
  let current: HTMLElement | undefined;
  let isDescribing = false;
  let showTimer = 0;
  let hideTimer = 0;
  // Safari on iOS fires a tap's click as a plain MouseEvent (no pointerType): the press that started it says whether it was a touch.
  let lastPointerType = '';
  let shownAtScroll = 0;

  function place(target: HTMLElement): void {
    const rect = target.getBoundingClientRect();
    const box = tip.getBoundingClientRect();
    const wantsBottom = target.dataset['tipPos'] === 'bottom';
    const fitsTop = rect.top - box.height - GAP >= VIEWPORT_MARGIN;
    const fitsBottom = rect.bottom + box.height + GAP <= window.innerHeight - VIEWPORT_MARGIN;
    const isBelow = wantsBottom ? fitsBottom || !fitsTop : !fitsTop && fitsBottom;
    const center = rect.left + rect.width / 2;
    const left = Math.min(Math.max(center - box.width / 2, VIEWPORT_MARGIN), window.innerWidth - box.width - VIEWPORT_MARGIN);
    tip.style.left = `${Math.round(left)}px`;
    tip.style.top = `${Math.round(isBelow ? rect.bottom + GAP : rect.top - box.height - GAP)}px`;
    tip.dataset['side'] = isBelow ? 'bottom' : 'top';
    tip.style.setProperty('--arrow-x', `${Math.round(Math.min(Math.max(center - left, 12), box.width - 12))}px`);
  }

  function releaseDescription(): void {
    if (isDescribing) current?.removeAttribute('aria-describedby');
    isDescribing = false;
  }

  function hide(): void {
    window.clearTimeout(showTimer);
    window.clearTimeout(hideTimer);
    releaseDescription();
    current = undefined;
    tip.hidden = true;
    tip.classList.remove('is-visible');
  }

  function show(target: HTMLElement): void {
    window.clearTimeout(showTimer);
    window.clearTimeout(hideTimer);
    if (!target.isConnected || !target.dataset['tip']) return;
    releaseDescription();
    current = target;
    if (tipText !== null) tipText.textContent = target.dataset['tip'] ?? '';
    tip.hidden = false;
    tip.classList.remove('is-visible');
    // A target that already carries its own description keeps it (the popup would only say the same thing twice).
    isDescribing = !target.hasAttribute('aria-describedby');
    if (isDescribing) target.setAttribute('aria-describedby', tip.id);
    shownAtScroll = window.scrollY;
    place(target);
    requestAnimationFrame(() => tip.classList.add('is-visible'));
  }

  function isInTip(node: EventTarget | null): boolean {
    return node instanceof Node && tip.contains(node);
  }

  function handlePointerOver(event: PointerEvent): void {
    if (event.pointerType === 'touch') return;
    if (isInTip(event.target)) { window.clearTimeout(hideTimer); return; }
    const target = elementTarget(event);
    if (target === undefined || target === current) return;
    window.clearTimeout(showTimer);
    showTimer = window.setTimeout(() => show(target), SHOW_DELAY_MS);
  }

  function handlePointerOut(event: PointerEvent): void {
    if (event.pointerType === 'touch' || current === undefined) return;
    const isLeavingTip = isInTip(event.target);
    const target = isLeavingTip ? current : elementTarget(event);
    if (target === undefined || isInTip(event.relatedTarget) || (event.relatedTarget instanceof Node && target.contains(event.relatedTarget))) return;
    window.clearTimeout(showTimer);
    window.clearTimeout(hideTimer);
    hideTimer = window.setTimeout(hide, HOVER_HIDE_DELAY_MS);
  }

  // A press on the tip's own text (to read or select it) keeps it open.
  function handlePointerDown(event: PointerEvent): void {
    lastPointerType = event.pointerType;
    if (elementTarget(event) === undefined && !isInTip(event.target)) hide();
  }

  // Touch has no hover: a tap toggles the tip (it never blocks the element's own action).
  function handleClick(event: MouseEvent): void {
    const target = elementTarget(event);
    if (target === undefined) return;
    if (((event as Partial<PointerEvent>).pointerType || lastPointerType) !== 'touch') return;
    if (current === target) hide();
    else show(target);
  }

  function handleFocusIn(event: FocusEvent): void {
    const target = elementTarget(event);
    if (target?.matches(':focus-visible')) show(target);
  }

  function handleFocusOut(event: FocusEvent): void {
    if (!isInTip(event.relatedTarget)) hide();
  }

  function handleKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape' && current !== undefined) hide();
  }

  function handleScroll(): void {
    if (current === undefined) return;
    if (Math.abs(window.scrollY - shownAtScroll) > SCROLL_HIDE_PX) hide();
    else place(current);
  }

  prepare(document);
  const observer = new MutationObserver((records) => records.forEach((record) => record.addedNodes.forEach((node) => {
    if (node instanceof HTMLElement && node !== tip) prepare(node.parentElement ?? node);
  })));
  observer.observe(document.body, { childList: true, subtree: true });
  document.addEventListener('pointerover', handlePointerOver);
  document.addEventListener('pointerout', handlePointerOut);
  document.addEventListener('pointerdown', handlePointerDown, true);
  document.addEventListener('click', handleClick, true);
  document.addEventListener('focusin', handleFocusIn);
  document.addEventListener('focusout', handleFocusOut);
  document.addEventListener('keydown', handleKeyDown);
  window.addEventListener('scroll', handleScroll, { passive: true, capture: true });
  window.addEventListener('resize', hide);
  return () => {
    observer.disconnect();
    document.removeEventListener('pointerover', handlePointerOver);
    document.removeEventListener('pointerout', handlePointerOut);
    document.removeEventListener('pointerdown', handlePointerDown, true);
    document.removeEventListener('click', handleClick, true);
    document.removeEventListener('focusin', handleFocusIn);
    document.removeEventListener('focusout', handleFocusOut);
    document.removeEventListener('keydown', handleKeyDown);
    window.removeEventListener('scroll', handleScroll, true);
    window.removeEventListener('resize', hide);
    tip.remove();
  };
}
