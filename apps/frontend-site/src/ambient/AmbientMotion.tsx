// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useRef, type ReactNode } from 'react';

import { birdAlpha, birdCap, countActive, createBirdPool, FIRST_SPAWN_SECONDS, launchBird, nextSpawnDelay, pickFlockSize, stepBird, wingFlap, type Bird } from './birdFlight';
import { createParticle, MAX_PARTICLES, particleAlpha, particleBudget, pickParticleKind, rmsToLevel, shouldSpawnGust, smoothLevel, stepParticle, type Particle } from './particleMotion';

const MAX_DEVICE_PIXEL_RATIO = 1.5;
const MAX_FRAME_SECONDS = 0.1;
const GLOW_TOKEN = '--amber';
const WIND_TOKEN = '--surface';
const BIRD_TOKEN = '--ink';

export type AmbientMotionProps = {
  readonly isActive: boolean;
  // Injectable so tests (and silent browsers) can drive the intensity.
  readonly readRms: () => number;
  // Absent = on: little birds crossing in light palettes.
  readonly isBirdsEnabled?: boolean;
};

const readToken = (name: string, fallback: string): string => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
const isDarkScheme = (): boolean => document.documentElement.dataset['scheme'] === 'dark';

type Colors = { readonly glow: string; readonly wind: string; readonly bird: string };

function drawGlow(context: CanvasRenderingContext2D, params: { readonly x: number; readonly y: number; readonly radius: number; readonly color: string }): void {
  const { x, y, radius, color } = params;
  const glow = context.createRadialGradient(x, y, 0, x, y, radius);
  glow.addColorStop(0, color);
  glow.addColorStop(1, 'transparent');
  context.fillStyle = glow;
  context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

function drawGust(context: CanvasRenderingContext2D, params: { readonly particle: Particle; readonly x: number; readonly y: number; readonly width: number; readonly color: string }): void {
  const { particle, x, y, width, color } = params;
  const length = particle.size * width;
  context.save();
  context.strokeStyle = color;
  context.lineWidth = 1.4;
  context.lineCap = 'round';
  context.beginPath();
  context.moveTo(x - length, y);
  context.bezierCurveTo(x - length * 0.6, y - 10, x - length * 0.3, y + 8, x, y - 2);
  context.stroke();
  context.restore();
}

function drawSeed(context: CanvasRenderingContext2D, params: { readonly particle: Particle; readonly x: number; readonly y: number; readonly colors: Colors }): void {
  const { particle, x, y, colors } = params;
  drawGlow(context, { x, y, radius: particle.size * 2.4, color: colors.glow });
  context.save();
  context.strokeStyle = colors.wind;
  context.lineWidth = 0.8;
  context.beginPath();
  for (let ray = 0; ray < 5; ray += 1) {
    const angle = particle.phase * 0.3 + (ray * Math.PI * 2) / 5;
    context.moveTo(x, y);
    context.lineTo(x + Math.cos(angle) * particle.size * 2.2, y + Math.sin(angle) * particle.size * 2.2);
  }
  context.stroke();
  context.restore();
}

// Two sine-flapped wings meeting at the body: the tips rise and fall, the elbows trail behind.
function drawBird(context: CanvasRenderingContext2D, params: { readonly bird: Bird; readonly width: number; readonly height: number; readonly color: string }): void {
  const { bird, width, height, color } = params;
  const span = bird.size * 0.5;
  const lift = wingFlap(bird.flapPhase) * span * 0.7;
  const x = bird.x * width;
  const y = bird.y * height;
  context.globalAlpha = birdAlpha(bird);
  context.strokeStyle = color;
  context.lineWidth = Math.max(1.2, bird.size / 8);
  context.beginPath();
  context.moveTo(x - span * bird.direction * 0.15, y - lift);
  context.quadraticCurveTo(x - span * 0.5 * bird.direction, y - lift * 0.9 - span * 0.25, x, y);
  context.quadraticCurveTo(x + span * 0.5 * bird.direction, y - lift * 0.9 - span * 0.25, x + span * bird.direction * 0.15, y - lift);
  context.stroke();
}

function drawParticle(context: CanvasRenderingContext2D, particle: Particle, params: { readonly width: number; readonly height: number; readonly level: number; readonly colors: Colors }): void {
  const { width, height, level, colors } = params;
  const x = particle.x * width;
  const y = particle.y * height;
  context.globalAlpha = particleAlpha(particle, level);
  if (particle.kind === 'gust') drawGust(context, { particle, x, y, width, color: colors.wind });
  else if (particle.kind === 'seed') drawSeed(context, { particle, x, y, colors });
  else drawGlow(context, { x, y, radius: particle.size * 4, color: colors.glow });
}

// A faint layer of wind carrying seeds left to right, with gust streaks (light palettes), or fireflies (dark ones), following how loud the sound is. Mounted only while the sound plays.
function AmbientMotionCanvas({ readRms, isBirdsEnabled }: { readonly readRms: () => number; readonly isBirdsEnabled: boolean }): ReactNode {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const maybeCanvas = canvasRef.current;
    const drawing = maybeCanvas?.getContext('2d');
    if (maybeCanvas === null || drawing === null || drawing === undefined) return undefined;
    const canvas: HTMLCanvasElement = maybeCanvas;
    const context: CanvasRenderingContext2D = drawing;
    const kind = pickParticleKind(isDarkScheme());
    const colors: Colors = { glow: readToken(GLOW_TOKEN, '#f3b13f'), wind: readToken(WIND_TOKEN, '#ffffff'), bird: readToken(BIRD_TOKEN, '#2b2b2b') };
    const birds = createBirdPool();
    const hasBirds = isBirdsEnabled && kind !== 'firefly';
    let birdTimer = FIRST_SPAWN_SECONDS;
    let shownBirds = 0;
    const particles: Particle[] = [];
    let level = 0;
    let lastTime = performance.now();
    let frameId = 0;
    let width = 0;
    let height = 0;

    function resize(): void {
      const ratio = Math.min(window.devicePixelRatio || 1, MAX_DEVICE_PIXEL_RATIO);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
    }

    function frame(now: number): void {
      const deltaSeconds = Math.min((now - lastTime) / 1000, MAX_FRAME_SECONDS);
      lastTime = now;
      level = smoothLevel({ previous: level, sample: rmsToLevel(readRms()), deltaSeconds });
      const target = Math.min(MAX_PARTICLES, particleBudget({ level, viewportWidth: width }));
      if (particles.length < target && (kind === 'firefly' || Math.random() < deltaSeconds * 2)) particles.push(createParticle({ kind, random: Math.random, isFromEdge: kind === 'seed' }));
      const gustCount = particles.filter((particle) => particle.kind === 'gust').length;
      if (particles.length < MAX_PARTICLES && shouldSpawnGust({ kind, gustCount, deltaSeconds, random: Math.random(), level })) particles.push(createParticle({ kind: 'gust', random: Math.random, isFromEdge: true }));
      context.clearRect(0, 0, width, height);
      for (let index = particles.length - 1; index >= 0; index -= 1) {
        const particle = particles[index];
        if (particle === undefined) continue;
        const isAlive = stepParticle(particle, { deltaSeconds, level });
        if (!isAlive || (particles.length > target && kind === 'firefly' && index === particles.length - 1)) { particles.splice(index, 1); continue; }
        drawParticle(context, particle, { width, height, level, colors });
      }
      if (hasBirds) updateBirds(deltaSeconds);
      frameId = window.requestAnimationFrame(frame);
    }

    function spawnFlock(): void {
      const size = pickFlockSize(Math.random());
      const direction = Math.random() < 0.5 ? 1 : -1;
      const anchorY = 0.1 + Math.random() * 0.5;
      let leader: Bird | undefined;
      for (let index = 0; index < size; index += 1) {
        const free = birds.find((bird, slot) => !bird.isActive && slot < birdCap(width));
        if (free === undefined) return;
        launchBird(free, { direction, anchorY, random: Math.random, index, leader });
        leader ??= free;
      }
    }

    function updateBirds(deltaSeconds: number): void {
      birdTimer -= deltaSeconds;
      if (birdTimer <= 0) {
        if (countActive(birds) === 0) spawnFlock();
        birdTimer = nextSpawnDelay({ level, random: Math.random() });
      }
      for (const bird of birds) {
        if (!bird.isActive || !stepBird(bird, { deltaSeconds, level })) continue;
        drawBird(context, { bird, width, height, color: colors.bird });
      }
      const active = countActive(birds);
      if (active !== shownBirds) { shownBirds = active; canvas.dataset['birds'] = String(active); }
    }

    function handleVisibility(): void {
      window.cancelAnimationFrame(frameId);
      if (document.hidden) return;
      lastTime = performance.now();
      frameId = window.requestAnimationFrame(frame);
    }

    resize();
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', handleVisibility);
    handleVisibility();
    return () => {
      window.cancelAnimationFrame(frameId);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [readRms, isBirdsEnabled]);

  return <canvas ref={canvasRef} className="ambient-motion" aria-hidden="true" data-testid="ambient-motion" />;
}

export function AmbientMotion({ isActive, readRms, isBirdsEnabled = true }: AmbientMotionProps): ReactNode {
  const prefersReducedMotion = useRef(typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  if (!isActive || prefersReducedMotion.current) return null;
  return <AmbientMotionCanvas readRms={readRms} isBirdsEnabled={isBirdsEnabled} />;
}
