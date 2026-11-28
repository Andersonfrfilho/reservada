// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useRef, type ReactNode } from 'react';

import { createParticle, MAX_PARTICLES, particleAlpha, particleBudget, pickParticleKind, rmsToLevel, smoothLevel, stepParticle, type Particle } from './particleMotion';

const MAX_DEVICE_PIXEL_RATIO = 1.5;
const MAX_FRAME_SECONDS = 0.1;
const PETAL_TOKEN = '--peach';
const PETAL_EDGE_TOKEN = '--teal';
const FIREFLY_TOKEN = '--amber';

export type AmbientMotionProps = {
  readonly isActive: boolean;
  // Injectable so tests (and silent browsers) can drive the intensity.
  readonly readRms: () => number;
};

const readToken = (name: string, fallback: string): string => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
const isDarkScheme = (): boolean => document.documentElement.dataset['scheme'] === 'dark';

function drawParticle(context: CanvasRenderingContext2D, particle: Particle, params: { readonly width: number; readonly height: number; readonly level: number; readonly colors: { readonly petal: string; readonly petalEdge: string; readonly firefly: string } }): void {
  const { width, height, level, colors } = params;
  const x = particle.x * width;
  const y = particle.y * height;
  context.globalAlpha = particleAlpha(particle, level);
  if (particle.kind === 'firefly') {
    const radius = particle.size * 4;
    const glow = context.createRadialGradient(x, y, 0, x, y, radius);
    glow.addColorStop(0, colors.firefly);
    glow.addColorStop(1, 'transparent');
    context.fillStyle = glow;
    context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    return;
  }
  context.save();
  context.translate(x, y);
  context.rotate(particle.phase);
  context.fillStyle = colors.petal;
  context.strokeStyle = colors.petalEdge;
  context.lineWidth = 0.6;
  context.beginPath();
  context.ellipse(0, 0, particle.size, particle.size * 0.55, 0, 0, Math.PI * 2);
  context.fill();
  context.stroke();
  context.restore();
}

// A faint layer of petals (light palettes) or fireflies (dark ones) that follows how loud the sound is. Mounted only while the sound plays.
function AmbientMotionCanvas({ readRms }: Pick<AmbientMotionProps, 'readRms'>): ReactNode {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const maybeCanvas = canvasRef.current;
    const drawing = maybeCanvas?.getContext('2d');
    if (maybeCanvas === null || drawing === null || drawing === undefined) return undefined;
    const canvas: HTMLCanvasElement = maybeCanvas;
    const context: CanvasRenderingContext2D = drawing;
    const kind = pickParticleKind(isDarkScheme());
    const colors = { petal: readToken(PETAL_TOKEN, '#fbe6dc'), petalEdge: readToken(PETAL_EDGE_TOKEN, '#1f8a8c'), firefly: readToken(FIREFLY_TOKEN, '#f3b13f') };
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
      if (particles.length < target && (kind === 'firefly' || Math.random() < deltaSeconds * 2)) particles.push(createParticle({ kind, random: Math.random, isFromEdge: kind === 'petal' }));
      context.clearRect(0, 0, width, height);
      for (let index = particles.length - 1; index >= 0; index -= 1) {
        const particle = particles[index];
        if (particle === undefined) continue;
        const isAlive = stepParticle(particle, { deltaSeconds, level });
        if (!isAlive || (particles.length > target && kind === 'firefly' && index === particles.length - 1)) { particles.splice(index, 1); continue; }
        drawParticle(context, particle, { width, height, level, colors });
      }
      frameId = window.requestAnimationFrame(frame);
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
  }, [readRms]);

  return <canvas ref={canvasRef} className="ambient-motion" aria-hidden="true" data-testid="ambient-motion" />;
}

export function AmbientMotion({ isActive, readRms }: AmbientMotionProps): ReactNode {
  const prefersReducedMotion = useRef(typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  if (!isActive || prefersReducedMotion.current) return null;
  return <AmbientMotionCanvas readRms={readRms} />;
}
