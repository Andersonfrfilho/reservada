// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { createParticle, MAX_GUSTS, MAX_PARTICLES, MIN_PARTICLES, particleAlpha, particleBudget, pickParticleKind, rmsToLevel, shouldSpawnGust, smoothLevel, stepParticle } from './particleMotion';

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

  test('dark palettes get fireflies, light ones wind-blown seeds', () => {
    expect(pickParticleKind(true)).toBe('firefly');
    expect(pickParticleKind(false)).toBe('seed');
  });
});

describe('ambient motion particles', () => {
  const fixedRandom = (): number => 0.5;

  test('a seed is carried left to right and leaves; a firefly stays on screen', () => {
    const seed = createParticle({ kind: 'seed', random: fixedRandom, isFromEdge: true });
    const startX = seed.x;
    let isAlive = true;
    for (let frame = 0; frame < 20000 && isAlive; frame += 1) isAlive = stepParticle(seed, { deltaSeconds: 0.05, level: 0.5 });
    expect(isAlive).toBe(false);
    expect(seed.x).toBeGreaterThan(startX);
    const firefly = createParticle({ kind: 'firefly', random: fixedRandom, isFromEdge: false });
    for (let frame = 0; frame < 2000; frame += 1) expect(stepParticle(firefly, { deltaSeconds: 0.05, level: 1 })).toBe(true);
    expect(firefly.x).toBeGreaterThanOrEqual(0);
    expect(firefly.y).toBeLessThanOrEqual(1);
  });

  test('a gust streak crosses left to right on a nearly straight line, faster with louder sound', () => {
    const quiet = createParticle({ kind: 'gust', random: fixedRandom, isFromEdge: true });
    const loud = createParticle({ kind: 'gust', random: fixedRandom, isFromEdge: true });
    stepParticle(quiet, { deltaSeconds: 0.5, level: 0 });
    stepParticle(loud, { deltaSeconds: 0.5, level: 1 });
    expect(loud.x).toBeGreaterThan(quiet.x);
    const startY = quiet.y;
    let isAlive = true;
    let widest = 0;
    for (let frame = 0; frame < 20000 && isAlive; frame += 1) {
      isAlive = stepParticle(quiet, { deltaSeconds: 0.05, level: 0.5 });
      widest = Math.max(widest, Math.abs(quiet.y - startY));
    }
    expect(isAlive).toBe(false);
    expect(widest).toBeLessThanOrEqual(0.03);
  });

  test('gusts are capped and only on light palettes', () => {
    const base = { deltaSeconds: 0.016, random: 0, level: 0.5 };
    expect(shouldSpawnGust({ ...base, kind: 'seed', gustCount: 0 })).toBe(true);
    expect(shouldSpawnGust({ ...base, kind: 'seed', gustCount: MAX_GUSTS })).toBe(false);
    expect(shouldSpawnGust({ ...base, kind: 'firefly', gustCount: 0 })).toBe(false);
    expect(shouldSpawnGust({ ...base, kind: 'seed', gustCount: 0, random: 0.99 })).toBe(false);
    expect(MAX_GUSTS).toBeLessThanOrEqual(3);
  });

  test('alpha stays faint', () => {
    const firefly = createParticle({ kind: 'firefly', random: fixedRandom, isFromEdge: false });
    for (let phase = 0; phase < 10; phase += 0.3) {
      firefly.phase = phase;
      expect(particleAlpha(firefly, 1)).toBeLessThanOrEqual(0.4);
    }
  });
});
