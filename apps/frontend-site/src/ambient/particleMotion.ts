// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.

// Pure parts of the sound-driven page motion: how loud the sound looks (smoothed), how many particles, and how each one moves.
export type ParticleKind = 'mote' | 'butterfly' | 'firefly';

export type Particle = {
  readonly kind: ParticleKind;
  x: number;
  y: number;
  size: number;
  phase: number;
  speed: number;
  drift: number;
  // Butterflies only: the height of their flight line and which way they cross.
  anchor: number;
  direction: 1 | -1;
};

export const MAX_BUTTERFLIES = 2;
const BUTTERFLY_SPAWN_PER_SECOND = 0.04;

export const MAX_PARTICLES = 30;
export const MIN_PARTICLES = 6;
const ATTACK_SECONDS = 0.35;
const RELEASE_SECONDS = 1.2;
// RMS of the generated ambience averages about 0.1 (peaks 0.3); this maps it to 0..1.
const RMS_FULL_SCALE = 0.2;
const NARROW_VIEWPORT_PX = 520;
const NARROW_VIEWPORT_CAP = 18;

const clamp = (value: number, minimum: number, maximum: number): number => Math.min(maximum, Math.max(minimum, value));

export function rmsToLevel(rms: number): number {
  return clamp(rms / RMS_FULL_SCALE, 0, 1);
}

export function smoothLevel(params: { readonly previous: number; readonly sample: number; readonly deltaSeconds: number }): number {
  const { previous, sample, deltaSeconds } = params;
  const timeConstant = sample > previous ? ATTACK_SECONDS : RELEASE_SECONDS;
  const weight = 1 - Math.exp(-Math.max(0, deltaSeconds) / timeConstant);
  return clamp(previous + (sample - previous) * weight, 0, 1);
}

export function particleBudget(params: { readonly level: number; readonly viewportWidth: number }): number {
  const cap = params.viewportWidth <= NARROW_VIEWPORT_PX ? NARROW_VIEWPORT_CAP : MAX_PARTICLES;
  return Math.round(MIN_PARTICLES + (cap - MIN_PARTICLES) * clamp(params.level, 0, 1));
}

// Dark palettes get fireflies, light ones golden sunlight motes (butterflies are added on top, rarely).
export function pickParticleKind(isDarkScheme: boolean): ParticleKind {
  return isDarkScheme ? 'firefly' : 'mote';
}

export function shouldSpawnButterfly(params: { readonly kind: ParticleKind; readonly butterflyCount: number; readonly deltaSeconds: number; readonly random: number }): boolean {
  if (params.kind !== 'mote' || params.butterflyCount >= MAX_BUTTERFLIES) return false;
  return params.random < params.deltaSeconds * BUTTERFLY_SPAWN_PER_SECOND;
}

export function createParticle(params: { readonly kind: ParticleKind; readonly random: () => number; readonly isFromEdge: boolean }): Particle {
  const { kind, random, isFromEdge } = params;
  const direction = random() < 0.5 ? 1 : -1;
  const isButterfly = kind === 'butterfly';
  return {
    kind,
    x: isButterfly ? (direction === 1 ? -0.04 : 1.04) : random(),
    y: isButterfly ? 0.2 + random() * 0.5 : isFromEdge ? 1.05 : random(),
    size: kind === 'butterfly' ? 10 + random() * 4 : kind === 'mote' ? 1.2 + random() * 1.8 : 1.6 + random() * 1.6,
    phase: random() * Math.PI * 2,
    speed: isButterfly ? 0.05 + random() * 0.04 : 0.008 + random() * 0.014,
    drift: 0.03 + random() * 0.05,
    anchor: 0,
    direction,
  };
}

// Positions are 0..1 of the viewport; motes drift up and sway, butterflies cross on a sine path, fireflies wander in place. Returns false once the particle left the screen.
export function stepParticle(particle: Particle, params: { readonly deltaSeconds: number; readonly level: number }): boolean {
  const { deltaSeconds, level } = params;
  const energy = 0.5 + level;
  if (particle.kind === 'butterfly') {
    if (particle.anchor === 0) particle.anchor = particle.y;
    particle.phase += deltaSeconds * 2.2;
    particle.x += particle.direction * particle.speed * deltaSeconds * energy;
    particle.y = particle.anchor + Math.sin(particle.phase * 0.45) * 0.05;
    return particle.x > -0.06 && particle.x < 1.06;
  }
  particle.phase += deltaSeconds * (particle.kind === 'mote' ? 0.8 : 0.7) * energy;
  particle.x += Math.sin(particle.phase) * particle.drift * deltaSeconds * energy;
  if (particle.kind === 'mote') {
    particle.y -= particle.speed * deltaSeconds * energy;
    return particle.y > -0.05 && particle.x > -0.05 && particle.x < 1.05;
  }
  particle.y += Math.cos(particle.phase * 0.8) * particle.drift * 0.6 * deltaSeconds * energy;
  particle.x = clamp(particle.x, 0, 1);
  particle.y = clamp(particle.y, 0, 1);
  return true;
}

// Fireflies and motes twinkle with their own phase; butterflies stay steady. Always faint so text contrast is untouched.
export function particleAlpha(particle: Particle, level: number): number {
  const base = 0.18 + 0.22 * level;
  if (particle.kind === 'butterfly') return 0.45 + 0.2 * level;
  return base * (0.4 + 0.6 * (0.5 + 0.5 * Math.sin(particle.phase * 2.3)));
}
