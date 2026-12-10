// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
const VIEWPORT_MARGIN = 8;
export const TOOLTIP_GAP = 8;

// Centered over the trigger, above it when it fits and below otherwise, never outside the viewport.
export function placeTooltipPopup(trigger: HTMLElement, popup: HTMLElement): void {
  const anchor = trigger.getBoundingClientRect();
  const box = popup.getBoundingClientRect();
  const left = Math.min(Math.max(anchor.left + anchor.width / 2 - box.width / 2, VIEWPORT_MARGIN), window.innerWidth - box.width - VIEWPORT_MARGIN);
  const fitsAbove = anchor.top - box.height - TOOLTIP_GAP >= VIEWPORT_MARGIN;
  popup.style.left = `${Math.round(left)}px`;
  popup.style.top = `${Math.round(fitsAbove ? anchor.top - box.height - TOOLTIP_GAP : anchor.bottom + TOOLTIP_GAP)}px`;
}
