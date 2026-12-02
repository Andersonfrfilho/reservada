// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.

// Pure parts of the sound-driven page motion: how loud the sound looks (smoothed), how many particles, and how each one moves.
export type ParticleKind = 'seed' | 'gust' | 'firefly';

export type Particle = {
  readonly kind: ParticleKind;
  x: number;
  y: number;
  size: number;
  phase: number;
  speed: number;
  drift: number;
  // Gusts only: the height of the streak line.
  anchor: number;
  direction: 1 | -1;
};

export const MAX_GUSTS = 3;
const GUST_SPAWN_PER_SECOND = 0.25;

export const MAX_PARTICLES = 30;
export const MIN_PARTICLES = 6;
const ATTACK_SECONDS = 0.8;
const RELEASE_SECONDS = 2.5;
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

// Dark palettes get fireflies; light ones get the wind: seeds carried left to right, with a few gust streaks on top.
export function pickParticleKind(isDarkScheme: boolean): ParticleKind {
  return isDarkScheme ? 'firefly' : 'seed';
}

export function shouldSpawnGust(params: { readonly kind: ParticleKind; readonly gustCount: number; readonly deltaSeconds: number; readonly random: number; readonly level: number }): boolean {
  if (params.kind !== 'seed' || params.gustCount >= MAX_GUSTS) return false;
  return params.random < params.deltaSeconds * GUST_SPAWN_PER_SECOND * (0.4 + params.level);
}

export function createParticle(params: { readonly kind: ParticleKind; readonly random: () => number; readonly isFromEdge: boolean }): Particle {
  const { kind, random, isFromEdge } = params;
  const isGust = kind === 'gust';
  const isWind = kind !== 'firefly';
  return {
    kind,
    x: isGust ? -0.3 : isWind && isFromEdge ? -0.03 : random(),
    y: isGust ? 0.15 + random() * 0.6 : random(),
    size: isGust ? 0.12 + random() * 0.14 : kind === 'seed' ? 1.4 + random() * 1.4 : 1.6 + random() * 1.6,
    phase: random() * Math.PI * 2,
    speed: isGust ? 0.16 + random() * 0.1 : kind === 'seed' ? 0.035 + random() * 0.035 : 0.008 + random() * 0.014,
    drift: 0.03 + random() * 0.05,
    anchor: 0,
    direction: 1,
  };
}

// Positions are 0..1 of the viewport; seeds and gusts travel left to right with the wind (faster when the sound rises), fireflies wander in place. Returns false once the particle left the screen.
export function stepParticle(particle: Particle, params: { readonly deltaSeconds: number; readonly level: number }): boolean {
  const { deltaSeconds, level } = params;
  const energy = 0.7 + 0.4 * level;
  if (particle.kind === 'gust') {
    if (particle.anchor === 0) particle.anchor = particle.y;
    particle.phase += deltaSeconds * 0.8;
    particle.x += particle.speed * deltaSeconds * energy;
    particle.y = particle.anchor + Math.sin(particle.phase) * 0.012;
    return particle.x - particle.size < 1.02;
  }
  if (particle.kind === 'seed') {
    particle.phase += deltaSeconds * 0.9 * energy;
    particle.x += particle.speed * deltaSeconds * energy;
    particle.y += (Math.sin(particle.phase) * particle.drift - 0.006) * deltaSeconds * energy;
    return particle.x < 1.04 && particle.y > -0.05 && particle.y < 1.05;
  }
  particle.phase += deltaSeconds * 0.7 * energy;
  particle.x += Math.sin(particle.phase) * particle.drift * deltaSeconds * energy;
  particle.y += Math.cos(particle.phase * 0.8) * particle.drift * 0.6 * deltaSeconds * energy;
  particle.x = clamp(particle.x, 0, 1);
  particle.y = clamp(particle.y, 0, 1);
  return true;
}

// Gust streaks fade in at the left edge and out at the right, so nothing pops.
function edgeFade(particle: Particle): number {
  const head = particle.x;
  return clamp(Math.min((head + 0.05) / 0.25, (1.02 - (head - particle.size)) / 0.25), 0, 1);
}

// Fireflies and seeds twinkle with their own phase; gusts are a faint streak. Always faint so text contrast is untouched.
export function particleAlpha(particle: Particle, level: number): number {
  const base = 0.18 + 0.22 * level;
  if (particle.kind === 'gust') return (0.08 + 0.1 * level) * edgeFade(particle);
  return base * (0.4 + 0.6 * (0.5 + 0.5 * Math.sin(particle.phase * 2.3)));
}
