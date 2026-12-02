// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { AmbientSynth } from './ambientSynth';
import { createRmsReader } from './rmsReader';
import { loopFadeLevel } from './trackLoop';

const FADE_SECONDS = 1.4;
const MASTER_GAIN = 0.8;
const START_TIMEOUT_MS = 10_000;
const LOOP_TICK_MS = 80;

// The company's own audio looped through the same Web Audio chain as the generated sound (element → loop fade → master → analyser/destination),
// so volume, fades, pause with the tab and the animation's RMS keep working.
export function createAmbientTrack(params: { readonly url: string; readonly onFailure: () => void }): AmbientSynth {
  let context: AudioContext | undefined;
  let master: GainNode | undefined;
  let loopGain: GainNode | undefined;
  let readRms: (() => number) | undefined;
  let element: HTMLAudioElement | undefined;
  let loopTimer: number | undefined;
  let pauseTimer: number | undefined;
  let volume = 0.6;

  function build(): HTMLAudioElement {
    context = new AudioContext();
    const audio = new Audio();
    audio.loop = true;
    audio.preload = 'none';
    audio.src = params.url;
    audio.addEventListener('error', params.onFailure);
    master = context.createGain();
    master.gain.value = 0;
    master.connect(context.destination);
    loopGain = context.createGain();
    const analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    readRms = createRmsReader(analyser);
    context.createMediaElementSource(audio).connect(loopGain);
    loopGain.connect(master);
    loopGain.connect(analyser);
    element = audio;
    return audio;
  }

  function fadeTo(target: number): void {
    if (context === undefined || master === undefined) return;
    master.gain.cancelScheduledValues(context.currentTime);
    master.gain.setValueAtTime(master.gain.value, context.currentTime);
    master.gain.linearRampToValueAtTime(target, context.currentTime + FADE_SECONDS);
  }

  function tickLoopFade(): void {
    if (context === undefined || loopGain === undefined || element === undefined) return;
    loopGain.gain.setTargetAtTime(loopFadeLevel({ currentTime: element.currentTime, duration: element.duration }), context.currentTime, 0.03);
  }

  function waitUntilPlaying(audio: HTMLAudioElement): Promise<void> {
    return new Promise((resolve, reject) => {
      const timeout = window.setTimeout(() => reject(new Error('Ambient audio took too long to start')), START_TIMEOUT_MS);
      audio.play().then(() => { window.clearTimeout(timeout); resolve(); }, (error: unknown) => { window.clearTimeout(timeout); reject(error); });
    });
  }

  return {
    async start() {
      window.clearTimeout(pauseTimer);
      const audio = element ?? build();
      await context?.resume();
      await waitUntilPlaying(audio);
      fadeTo(volume * MASTER_GAIN);
      loopTimer ??= window.setInterval(tickLoopFade, LOOP_TICK_MS);
    },
    stop() {
      fadeTo(0);
      window.clearInterval(loopTimer);
      loopTimer = undefined;
      window.clearTimeout(pauseTimer);
      pauseTimer = window.setTimeout(() => { element?.pause(); void context?.suspend(); }, FADE_SECONDS * 1000 + 100);
    },
    setVolume(next) {
      volume = next;
      if (context !== undefined && master !== undefined && master.gain.value > 0) fadeTo(volume * MASTER_GAIN);
    },
    readRms: () => readRms?.() ?? 0,
    dispose() {
      window.clearInterval(loopTimer);
      window.clearTimeout(pauseTimer);
      element?.removeEventListener('error', params.onFailure);
      element?.pause();
      element?.removeAttribute('src');
      void context?.close();
      context = undefined; master = undefined; loopGain = undefined; readRms = undefined; element = undefined;
    },
  };
}
