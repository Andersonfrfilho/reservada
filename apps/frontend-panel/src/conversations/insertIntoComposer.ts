// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// The SDK composer is a controlled field with no outside handle yet: writing through the native setter and firing `input` is what React listens to.
export function insertIntoComposer(origin: HTMLElement | null, text: string): void {
  const field = origin?.closest('.cv-workspace-pane')?.querySelector<HTMLTextAreaElement>('textarea');
  if (!field) return;
  const current = field.value.replace(/\s+$/, '');
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
  setter?.call(field, current === '' ? text : `${current} ${text}`);
  field.dispatchEvent(new Event('input', { bubbles: true }));
  field.focus();
}
