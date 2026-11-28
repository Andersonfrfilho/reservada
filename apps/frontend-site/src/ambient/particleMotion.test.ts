// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { createParticle, MAX_BUTTERFLIES, MAX_PARTICLES, MIN_PARTICLES, particleAlpha, particleBudget, pickParticleKind, rmsToLevel, shouldSpawnButterfly, smoothLevel, stepParticle } from './particleMotion';

describe('ambient motion level', () => {
  test('rms maps to 0..1 and is clamped', () => {
    expect(rmsToLevel(0)).toBe(0);
    expect(rmsToLevel(10)).toBe(1);
    expect(rmsToLevel(-1)).toBe(0);
  });

  test('rises faster than it falls and never overshoots the sample', () => {
    const rising = smoothLevel({ previous: 0, sample: 1, deltaSeconds: 0.1 });
    const falling = 1 - smoothLevel({ previous: 1, sample: 0, deltaSeconds: 0.1 });
    expect(rising).toBeGreaterThan(falling);
    expect(rising).toBeLessThan(1);
    expect(smoothLevel({ previous: 0.5, sample: 0.5, deltaSeconds: 5 })).toBeCloseTo(0.5);
    expect(smoothLevel({ previous: 0.3, sample: 0.9, deltaSeconds: 0 })).toBeCloseTo(0.3);
  });
});

describe('ambient motion budget', () => {
  test('never above 30 and lower on a phone', () => {
    expect(particleBudget({ level: 5, viewportWidth: 1366 })).toBe(MAX_PARTICLES);
    expect(particleBudget({ level: 0, viewportWidth: 1366 })).toBe(MIN_PARTICLES);
    expect(particleBudget({ level: 1, viewportWidth: 375 })).toBeLessThan(MAX_PARTICLES);
    expect(MAX_PARTICLES).toBeLessThanOrEqual(30);
  });

  test('dark palettes get fireflies, light ones sunlight motes', () => {
    expect(pickParticleKind(true)).toBe('firefly');
    expect(pickParticleKind(false)).toBe('mote');
  });
});

describe('ambient motion particles', () => {
  const fixedRandom = (): number => 0.5;

  test('a mote drifts up and eventually leaves; a firefly stays on screen', () => {
    const mote = createParticle({ kind: 'mote', random: fixedRandom, isFromEdge: true });
    let isAlive = true;
    for (let frame = 0; frame < 20000 && isAlive; frame += 1) isAlive = stepParticle(mote, { deltaSeconds: 0.05, level: 0.5 });
    expect(isAlive).toBe(false);
    expect(mote.y).toBeLessThan(0.5);
    const firefly = createParticle({ kind: 'firefly', random: fixedRandom, isFromEdge: false });
    for (let frame = 0; frame < 2000; frame += 1) expect(stepParticle(firefly, { deltaSeconds: 0.05, level: 1 })).toBe(true);
    expect(firefly.x).toBeGreaterThanOrEqual(0);
    expect(firefly.y).toBeLessThanOrEqual(1);
  });

  test('a butterfly crosses the screen on a bounded sine path and then leaves', () => {
    const butterfly = createParticle({ kind: 'butterfly', random: fixedRandom, isFromEdge: true });
    const startY = butterfly.y;
    let isAlive = true;
    let widest = 0;
    for (let frame = 0; frame < 20000 && isAlive; frame += 1) {
      isAlive = stepParticle(butterfly, { deltaSeconds: 0.05, level: 0.5 });
      widest = Math.max(widest, Math.abs(butterfly.y - startY));
    }
    expect(isAlive).toBe(false);
    expect(widest).toBeGreaterThan(0.01);
    expect(widest).toBeLessThanOrEqual(0.06);
  });

  test('butterflies are rare, capped, and only on light palettes', () => {
    const base = { deltaSeconds: 0.016, random: 0 };
    expect(shouldSpawnButterfly({ ...base, kind: 'mote', butterflyCount: 0 })).toBe(true);
    expect(shouldSpawnButterfly({ ...base, kind: 'mote', butterflyCount: MAX_BUTTERFLIES })).toBe(false);
    expect(shouldSpawnButterfly({ ...base, kind: 'firefly', butterflyCount: 0 })).toBe(false);
    expect(shouldSpawnButterfly({ ...base, kind: 'mote', butterflyCount: 0, random: 0.5 })).toBe(false);
    expect(MAX_BUTTERFLIES).toBeLessThanOrEqual(2);
  });

  test('alpha stays faint', () => {
    const firefly = createParticle({ kind: 'firefly', random: fixedRandom, isFromEdge: false });
    for (let phase = 0; phase < 10; phase += 0.3) {
      firefly.phase = phase;
      expect(particleAlpha(firefly, 1)).toBeLessThanOrEqual(0.4);
    }
  });
});
