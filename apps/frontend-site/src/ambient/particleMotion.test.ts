// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { createParticle, MAX_PARTICLES, MIN_PARTICLES, particleAlpha, particleBudget, pickParticleKind, rmsToLevel, smoothLevel, stepParticle } from './particleMotion';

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

  test('dark palettes get fireflies, light ones petals', () => {
    expect(pickParticleKind(true)).toBe('firefly');
    expect(pickParticleKind(false)).toBe('petal');
  });
});

describe('ambient motion particles', () => {
  const fixedRandom = (): number => 0.5;

  test('a petal falls and eventually leaves; a firefly stays on screen', () => {
    const petal = createParticle({ kind: 'petal', random: fixedRandom, isFromEdge: true });
    let isAlive = true;
    for (let frame = 0; frame < 20000 && isAlive; frame += 1) isAlive = stepParticle(petal, { deltaSeconds: 0.05, level: 0.5 });
    expect(isAlive).toBe(false);
    const firefly = createParticle({ kind: 'firefly', random: fixedRandom, isFromEdge: false });
    for (let frame = 0; frame < 2000; frame += 1) expect(stepParticle(firefly, { deltaSeconds: 0.05, level: 1 })).toBe(true);
    expect(firefly.x).toBeGreaterThanOrEqual(0);
    expect(firefly.y).toBeLessThanOrEqual(1);
  });

  test('alpha stays faint', () => {
    const firefly = createParticle({ kind: 'firefly', random: fixedRandom, isFromEdge: false });
    for (let phase = 0; phase < 10; phase += 0.3) {
      firefly.phase = phase;
      expect(particleAlpha(firefly, 1)).toBeLessThanOrEqual(0.4);
    }
  });
});
