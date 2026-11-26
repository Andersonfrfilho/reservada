// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Durations live in styles/motion-tokens.css; JS reads them there so reduced motion (tokens at 0s) also stops what CSS cannot.
export function readMotionMs(token: '--motion-fast' | '--motion-base' | '--motion-slow'): number {
  const raw = getComputedStyle(document.documentElement).getPropertyValue(token).trim();
  if (raw.endsWith('ms')) return Number.parseFloat(raw);
  if (raw.endsWith('s')) return Number.parseFloat(raw) * 1000;
  return 0;
}
