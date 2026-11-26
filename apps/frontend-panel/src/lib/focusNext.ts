// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Fast fill: a masked field that just received all its characters hands the focus to the next field of the form.
export function focusNextField(current: HTMLElement): void {
  const controls = [...(current.closest('form, section')?.querySelectorAll<HTMLElement>('input:not([hidden]):not([type="file"]), button.sort-trigger, textarea') ?? [])];
  const next = controls[controls.indexOf(current) + 1];
  window.requestAnimationFrame(() => next?.focus());
}
