// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.

// Floating buttons (the chat, the WhatsApp button and the assistant's figure) must never sit over a dialog's action row: on a
// phone the chat button covered "Reservar e pagar o sinal". While any `aria-modal="true"` dialog is in the page the root
// carries `data-modal-open`, and the styles hide those buttons until the dialog closes.
export const MODAL_OPEN_ATTRIBUTE = 'data-modal-open';

export function hasOpenModal(root: ParentNode): boolean {
  return root.querySelector('[aria-modal="true"]') !== null;
}

export function watchOpenModals(root: HTMLElement = document.documentElement): () => void {
  let frame = 0;
  const sync = (): void => {
    frame = 0;
    if (hasOpenModal(document)) root.setAttribute(MODAL_OPEN_ATTRIBUTE, ''); else root.removeAttribute(MODAL_OPEN_ATTRIBUTE);
  };
  const schedule = (): void => { if (frame === 0) frame = requestAnimationFrame(sync); };
  const observer = new MutationObserver(schedule);
  observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-modal'] });
  sync();
  return () => { observer.disconnect(); if (frame !== 0) cancelAnimationFrame(frame); root.removeAttribute(MODAL_OPEN_ATTRIBUTE); };
}
