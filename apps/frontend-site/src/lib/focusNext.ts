// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Fast fill: a field that just got all its characters hands the focus on (validation of the field still runs on submit/blur).
export function focusNext(nextId: string): void {
  window.requestAnimationFrame(() => document.getElementById(nextId)?.focus());
}
