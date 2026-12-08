// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.

// The "Outra data" row of the robot (a 🗓️ chip) opens the site's own calendar instead of asking to type a date: the chosen dates
// go back as the visitor's message in the form the robot reads ("18/12/2026 a 20/12/2026"), through the chat's own field.
const CALENDAR_OPTION_PREFIX = '🗓';

export function isCalendarOption(target: EventTarget | null): boolean {
  const option = target instanceof Element ? target.closest('.option') : null;
  return option !== null && (option.textContent ?? '').trim().startsWith(CALENDAR_OPTION_PREFIX);
}

function dayText(date: Date): string {
  return `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}/${date.getFullYear()}`;
}

export function datesMessageOf(params: { readonly checkIn: Date; readonly checkOut: Date | undefined }): string {
  return params.checkOut === undefined ? dayText(params.checkIn) : `${dayText(params.checkIn)} a ${dayText(params.checkOut)}`;
}

// Types the message in the widget's field and submits its form, so it shows and is sent like anything the visitor wrote.
export function sendThroughWidget(root: ShadowRoot, text: string): void {
  const form = root.querySelector<HTMLFormElement>('form.composer');
  const input = root.querySelector<HTMLInputElement>('form.composer input.input');
  if (!form || !input) return;
  input.value = text;
  form.requestSubmit();
}
