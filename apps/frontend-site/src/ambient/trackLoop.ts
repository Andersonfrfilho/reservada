// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export const LOOP_FADE_SECONDS = 0.8;

// Level (0..1) that hides the seam of a looping track: fades out before the end and back in after the restart.
// Tracks too short to fade both ways stay at full level.
export function loopFadeLevel(params: { readonly currentTime: number; readonly duration: number; readonly fadeSeconds?: number }): number {
  const { currentTime, duration, fadeSeconds = LOOP_FADE_SECONDS } = params;
  if (!Number.isFinite(duration) || duration < fadeSeconds * 4) return 1;
  const fadeIn = currentTime / fadeSeconds;
  const fadeOut = (duration - currentTime) / fadeSeconds;
  return Math.min(1, Math.max(0, Math.min(fadeIn, fadeOut)));
}
