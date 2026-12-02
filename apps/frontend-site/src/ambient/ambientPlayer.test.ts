// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { createAmbientPlayer } from './ambientPlayer';
import type { AmbientSynth } from './ambientSynth';
import { LOOP_FADE_SECONDS, loopFadeLevel } from './trackLoop';

function fakeSource(label: string, options: { readonly failsToStart?: boolean; readonly rms?: number } = {}) {
  const calls: string[] = [];
  const source: AmbientSynth = {
    start: async () => { calls.push(`${label}:start`); if (options.failsToStart) throw new Error('não toca'); },
    stop: () => { calls.push(`${label}:stop`); },
    setVolume: (volume) => { calls.push(`${label}:volume:${volume}`); },
    dispose: () => { calls.push(`${label}:dispose`); },
    readRms: () => options.rms ?? 0,
  };
  return { source, calls };
}

describe('createAmbientPlayer', () => {
  test('sem áudio da empresa toca só o som gerado', async () => {
    const synth = fakeSource('synth');
    const player = createAmbientPlayer({ audioUrl: null, createTrack: () => { throw new Error('não deveria criar a faixa'); }, createSynth: () => synth.source });
    await player.start();
    expect(synth.calls).toEqual(['synth:volume:0.6', 'synth:start']);
  });

  test('com áudio toca a faixa e o RMS vem dela', async () => {
    const track = fakeSource('track', { rms: 0.3 });
    const player = createAmbientPlayer({ audioUrl: '/v1/public/x/media/1', createTrack: () => track.source, createSynth: () => fakeSource('synth').source });
    await player.start();
    expect(track.calls).toEqual(['track:start']);
    expect(player.readRms()).toBe(0.3);
  });

  test('se a faixa não toca, cai no som gerado com o volume já escolhido', async () => {
    const track = fakeSource('track', { failsToStart: true });
    const synth = fakeSource('synth');
    const player = createAmbientPlayer({ audioUrl: '/a', createTrack: () => track.source, createSynth: () => synth.source });
    player.setVolume(0.4);
    await player.start();
    expect(track.calls).toContain('track:dispose');
    expect(synth.calls).toEqual(['synth:volume:0.4', 'synth:start']);
  });

  test('se a faixa quebra depois de tocar, o som gerado assume enquanto está ligado', async () => {
    const track = fakeSource('track');
    const synth = fakeSource('synth');
    let breakTrack = (): void => undefined;
    const player = createAmbientPlayer({ audioUrl: '/a', createTrack: (onFailure) => { breakTrack = onFailure; return track.source; }, createSynth: () => synth.source });
    await player.start();
    breakTrack();
    expect(synth.calls).toContain('synth:start');
    player.stop();
    expect(synth.calls).toContain('synth:stop');
  });

  test('falha da faixa com o som parado não liga nada', async () => {
    const synth = fakeSource('synth');
    let breakTrack = (): void => undefined;
    createAmbientPlayer({ audioUrl: '/a', createTrack: (onFailure) => { breakTrack = onFailure; return fakeSource('track').source; }, createSynth: () => synth.source });
    breakTrack();
    expect(synth.calls).not.toContain('synth:start');
  });
});

describe('loopFadeLevel', () => {
  test('sobe no começo, desce no fim e fica cheio no meio', () => {
    expect(loopFadeLevel({ currentTime: 0, duration: 60 })).toBe(0);
    expect(loopFadeLevel({ currentTime: LOOP_FADE_SECONDS / 2, duration: 60 })).toBeCloseTo(0.5);
    expect(loopFadeLevel({ currentTime: 30, duration: 60 })).toBe(1);
    expect(loopFadeLevel({ currentTime: 60 - LOOP_FADE_SECONDS / 4, duration: 60 })).toBeCloseTo(0.25);
  });

  test('faixa curta ou duração desconhecida não faz fade', () => {
    expect(loopFadeLevel({ currentTime: 0.1, duration: 2 })).toBe(1);
    expect(loopFadeLevel({ currentTime: 1, duration: Number.NaN })).toBe(1);
    expect(loopFadeLevel({ currentTime: 1, duration: Number.POSITIVE_INFINITY })).toBe(1);
  });
});
