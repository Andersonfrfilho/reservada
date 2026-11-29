// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { birdAlpha, birdCap, BIRD_MAX_ALPHA, countActive, createBirdPool, launchBird, MAX_BIRD_SIZE, MAX_BIRDS, MAX_BIRDS_NARROW, MAX_FLOCK, MAX_SPAWN_SECONDS, MIN_BIRD_SIZE, MIN_SPAWN_SECONDS, nextSpawnDelay, pickFlockSize, stepBird, wingFlap } from './birdFlight';

const fixedRandom = (): number => 0.5;

describe('bird schedule', () => {
  test('a crossing every 8 to 20 seconds, sooner when the sound is louder', () => {
    expect(nextSpawnDelay({ level: 0, random: 0 })).toBe(MIN_SPAWN_SECONDS);
    expect(nextSpawnDelay({ level: 0, random: 1 })).toBe(MAX_SPAWN_SECONDS);
    expect(nextSpawnDelay({ level: 1, random: 0.5 })).toBeLessThan(nextSpawnDelay({ level: 0, random: 0.5 }));
  });

  test('flocks are 1 to 4 birds, mostly one', () => {
    expect(pickFlockSize(0)).toBe(1);
    expect(pickFlockSize(0.999)).toBe(MAX_FLOCK);
    for (let step = 0; step <= 100; step += 1) {
      const size = pickFlockSize(step / 100);
      expect(size).toBeGreaterThanOrEqual(1);
      expect(size).toBeLessThanOrEqual(MAX_FLOCK);
    }
  });

  test('at most 6 on screen, 3 on a phone', () => {
    expect(birdCap(1366)).toBe(MAX_BIRDS);
    expect(birdCap(375)).toBe(MAX_BIRDS_NARROW);
    expect(createBirdPool()).toHaveLength(MAX_BIRDS);
  });
});

describe('bird flight', () => {
  test('crosses left to right and frees itself on the far side', () => {
    const bird = createBirdPool()[0]!;
    launchBird(bird, { direction: 1, anchorY: 0.3, random: fixedRandom, index: 0, leader: undefined });
    expect(bird.isActive).toBe(true);
    expect(bird.x).toBeLessThan(0);
    let steps = 0;
    while (stepBird(bird, { deltaSeconds: 0.05, level: 0 }) && steps < 5000) steps += 1;
    expect(bird.x).toBeGreaterThan(1);
    expect(bird.isActive).toBe(false);
    expect(steps).toBeLessThan(5000);
  });

  test('crosses right to left too, along a gentle curve', () => {
    const bird = createBirdPool()[0]!;
    launchBird(bird, { direction: -1, anchorY: 0.4, random: fixedRandom, index: 0, leader: undefined });
    expect(bird.x).toBeGreaterThan(1);
    let low = 1;
    let high = 0;
    while (stepBird(bird, { deltaSeconds: 0.05, level: 0.5 })) {
      low = Math.min(low, bird.y);
      high = Math.max(high, bird.y);
    }
    expect(bird.x).toBeLessThan(0);
    expect(high - low).toBeGreaterThan(0);
    expect(high - low).toBeLessThan(0.25);
  });

  test('size stays 10 to 22 px and followers keep the leader formation', () => {
    const [leader, follower] = createBirdPool();
    launchBird(leader!, { direction: 1, anchorY: 0.3, random: () => 1, index: 0, leader: undefined });
    launchBird(follower!, { direction: 1, anchorY: 0.3, random: () => 1, index: 1, leader: leader });
    for (const bird of [leader!, follower!]) {
      expect(bird.size).toBeGreaterThanOrEqual(MIN_BIRD_SIZE);
      expect(bird.size).toBeLessThanOrEqual(MAX_BIRD_SIZE);
    }
    expect(follower!.x).toBeLessThan(leader!.x);
    expect(follower!.curvePhase).toBe(leader!.curvePhase);
    expect(countActive([leader!, follower!])).toBe(2);
  });

  test('louder sound makes them faster', () => {
    const quiet = createBirdPool()[0]!;
    const loud = createBirdPool()[0]!;
    launchBird(quiet, { direction: 1, anchorY: 0.3, random: fixedRandom, index: 0, leader: undefined });
    launchBird(loud, { direction: 1, anchorY: 0.3, random: fixedRandom, index: 0, leader: undefined });
    stepBird(quiet, { deltaSeconds: 1, level: 0 });
    stepBird(loud, { deltaSeconds: 1, level: 1 });
    expect(loud.x).toBeGreaterThan(quiet.x);
  });
});

describe('bird wings and look', () => {
  test('the flap swings between -1 and 1', () => {
    let low = 1;
    let high = -1;
    for (let phase = 0; phase < 7; phase += 0.1) {
      low = Math.min(low, wingFlap(phase));
      high = Math.max(high, wingFlap(phase));
    }
    expect(low).toBeLessThan(-0.99);
    expect(high).toBeGreaterThan(0.99);
  });

  test('faint, and fully faded at both ends', () => {
    const bird = createBirdPool()[0]!;
    launchBird(bird, { direction: 1, anchorY: 0.3, random: fixedRandom, index: 0, leader: undefined });
    bird.x = 0.5;
    expect(birdAlpha(bird)).toBeCloseTo(BIRD_MAX_ALPHA);
    bird.x = -0.06;
    expect(birdAlpha(bird)).toBe(0);
    bird.x = 1.06;
    expect(birdAlpha(bird)).toBe(0);
    bird.direction = -1;
    bird.x = 0.5;
    expect(birdAlpha(bird)).toBeCloseTo(BIRD_MAX_ALPHA);
  });
});
