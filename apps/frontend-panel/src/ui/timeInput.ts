// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
const TYPED_TIME_PATTERN = /^(\d{1,2})(?:\s*(?::|h)\s*(\d{1,2})?)?$/;

export function formatTime(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

// Accepts "12", "12h", "12h30", "12:30", "9:5"; anything outside 00:00–23:59 is rejected.
export function parseTypedTime(typed: string): string | undefined {
  const match = TYPED_TIME_PATTERN.exec(typed.trim().toLowerCase());
  if (match === null) return undefined;
  const hour = Number(match[1]);
  const minute = match[2] === undefined ? 0 : Number(match[2]);
  if (hour > 23 || minute > 59) return undefined;
  return formatTime(hour, minute);
}
