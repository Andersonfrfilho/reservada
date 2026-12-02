// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.

// Pure parts of the passing birds: when one crosses, how a flock is laid out, the flight curve and the wing flap. Birds live in a fixed pool, so the frame loop never allocates.
export type Bird = {
  isActive: boolean;
  x: number;
  y: number;
  // Viewport-relative height the curve oscillates around.
  anchorY: number;
  size: number;
  speed: number;
  direction: 1 | -1;
  flapPhase: number;
  flapRate: number;
  curvePhase: number;
  curveAmplitude: number;
  curveRate: number;
  bobPhase: number;
};

export const MAX_BIRDS = 6;
export const MAX_BIRDS_NARROW = 3;
export const MAX_FLOCK = 4;
export const MIN_BIRD_SIZE = 10;
export const MAX_BIRD_SIZE = 22;
export const MIN_SPAWN_SECONDS = 8;
export const MAX_SPAWN_SECONDS = 20;
export const FIRST_SPAWN_SECONDS = 3;
export const BIRD_MAX_ALPHA = 0.4;
const NARROW_VIEWPORT_PX = 520;
const LOUD_SPAWN_FACTOR = 0.5;
const OFFSCREEN_MARGIN = 0.06;

const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));

export function createBirdPool(): Bird[] {
  return Array.from({ length: MAX_BIRDS }, () => ({ isActive: false, x: 0, y: 0, anchorY: 0, size: 0, speed: 0, direction: 1, flapPhase: 0, flapRate: 0, curvePhase: 0, curveAmplitude: 0, curveRate: 0, bobPhase: 0 }));
}

export function birdCap(viewportWidth: number): number {
  return viewportWidth < NARROW_VIEWPORT_PX ? MAX_BIRDS_NARROW : MAX_BIRDS;
}

// Seconds until the next crossing: 8 to 20 s, shorter (down to half) the louder the sound is.
export function nextSpawnDelay(params: { readonly level: number; readonly random: number }): number {
  const base = MIN_SPAWN_SECONDS + params.random * (MAX_SPAWN_SECONDS - MIN_SPAWN_SECONDS);
  return base * (1 - LOUD_SPAWN_FACTOR * clamp(params.level, 0, 1));
}

// Mostly lone birds; now and then a loose flock of 2 to 4.
export function pickFlockSize(random: number): number {
  if (random < 0.65) return 1;
  return 2 + Math.min(MAX_FLOCK - 2, Math.floor(((random - 0.65) / 0.35) * (MAX_FLOCK - 1)));
}

export function countActive(birds: readonly Bird[]): number {
  let total = 0;
  for (const bird of birds) if (bird.isActive) total += 1;
  return total;
}

type LaunchParams = { readonly direction: 1 | -1; readonly anchorY: number; readonly random: () => number };

// Wakes a pooled bird just outside the screen; `index` places it behind the leader in a loose V.
export function launchBird(bird: Bird, params: LaunchParams & { readonly index: number; readonly leader: Bird | undefined }): void {
  const { direction, anchorY, random, index, leader } = params;
  const rank = Math.ceil(index / 2);
  const side = index % 2 === 0 ? 1 : -1;
  bird.isActive = true;
  bird.direction = direction;
  bird.size = leader && index > 0 ? clamp(leader.size * (0.8 + random() * 0.3), MIN_BIRD_SIZE, MAX_BIRD_SIZE) : MIN_BIRD_SIZE + random() * (MAX_BIRD_SIZE - MIN_BIRD_SIZE);
  bird.speed = leader && index > 0 ? leader.speed * (0.96 + random() * 0.08) : 0.05 + random() * 0.035;
  bird.x = (direction === 1 ? -OFFSCREEN_MARGIN : 1 + OFFSCREEN_MARGIN) - direction * rank * (0.025 + random() * 0.02);
  bird.anchorY = clamp(anchorY + (index > 0 ? side * rank * (0.015 + random() * 0.02) : 0), 0.08, 0.7);
  bird.y = bird.anchorY;
  bird.flapPhase = random() * Math.PI * 2;
  bird.flapRate = 9 + random() * 4;
  bird.curvePhase = leader && index > 0 ? leader.curvePhase : random() * Math.PI * 2;
  bird.curveAmplitude = leader && index > 0 ? leader.curveAmplitude : 0.03 + random() * 0.05;
  bird.curveRate = leader && index > 0 ? leader.curveRate : 0.5 + random() * 0.6;
  bird.bobPhase = random() * Math.PI * 2;
}

// Returns false once the bird has crossed and left the screen (it is then free for the pool).
export function stepBird(bird: Bird, params: { readonly deltaSeconds: number; readonly level: number }): boolean {
  const { deltaSeconds, level } = params;
  bird.flapPhase += deltaSeconds * bird.flapRate * (0.9 + 0.3 * level);
  bird.bobPhase += deltaSeconds * 2.2;
  bird.curvePhase += deltaSeconds * bird.curveRate;
  bird.x += bird.direction * bird.speed * deltaSeconds * (0.85 + 0.3 * level);
  bird.y = bird.anchorY + Math.sin(bird.curvePhase) * bird.curveAmplitude + Math.sin(bird.bobPhase) * 0.004;
  const isStillCrossing = bird.direction === 1 ? bird.x < 1 + OFFSCREEN_MARGIN * 2 : bird.x > -OFFSCREEN_MARGIN * 2;
  if (!isStillCrossing) bird.isActive = false;
  return isStillCrossing;
}

// Wing lift in -1..1: sine flap, rounded off so the downstroke lingers a little.
export function wingFlap(flapPhase: number): number {
  return Math.sin(flapPhase);
}

// Fades in at the entering edge and out at the far one, and stays faint so text contrast is untouched.
export function birdAlpha(bird: Bird): number {
  const travelled = bird.direction === 1 ? bird.x : 1 - bird.x;
  return BIRD_MAX_ALPHA * clamp(Math.min((travelled + OFFSCREEN_MARGIN) / 0.12, (1 + OFFSCREEN_MARGIN - travelled) / 0.12), 0, 1);
}
