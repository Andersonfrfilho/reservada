// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
type DismissParams = {
  readonly target: EventTarget;
  readonly isInside: (node: EventTarget | null) => boolean;
  readonly close: () => void;
};

// While a popup tip is open: Escape closes only the tip (the dialog around it stays), and a press outside closes it (the way a touch tip goes away).
// Capture phase, so the dialog's own Escape handling never sees the key.
export function attachTooltipDismiss({ target, isInside, close }: DismissParams): () => void {
  function handleKeyDown(event: Event): void {
    if ((event as KeyboardEvent).key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    close();
  }
  function handlePointerDown(event: Event): void {
    if (!isInside(event.target)) close();
  }
  target.addEventListener('keydown', handleKeyDown, true);
  target.addEventListener('pointerdown', handlePointerDown, true);
  return () => {
    target.removeEventListener('keydown', handleKeyDown, true);
    target.removeEventListener('pointerdown', handlePointerDown, true);
  };
}
