// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.

// A soft nature ambience made on the fly with the Web Audio API (no audio file): wind and a stream of filtered noise, plus bird chirps now and then.
export type AmbientSynth = {
  readonly start: () => Promise<void>;
  readonly stop: () => void;
  readonly setVolume: (volume: number) => void;
  readonly dispose: () => void;
  // Root-mean-square of what is playing (before volume), 0 when nothing is.
  readonly readRms: () => number;
};

const FADE_SECONDS = 1.4;
const NOISE_SECONDS = 4;
const MASTER_GAIN = 0.55;
const MINIMUM_CHIRP_GAP_MS = 3500;
const CHIRP_GAP_SPREAD_MS = 8000;

const randomBetween = (minimum: number, maximum: number): number => minimum + Math.random() * (maximum - minimum);

function createNoiseBuffer(context: AudioContext, kind: 'brown' | 'white'): AudioBuffer {
  const buffer = context.createBuffer(1, context.sampleRate * NOISE_SECONDS, context.sampleRate);
  const samples = buffer.getChannelData(0);
  let last = 0;
  for (let index = 0; index < samples.length; index += 1) {
    const white = Math.random() * 2 - 1;
    last = (last + 0.02 * white) / 1.02;
    samples[index] = kind === 'brown' ? last * 3.5 : white * 0.5;
  }
  return buffer;
}

function connectNoiseLayer(params: { context: AudioContext; destination: AudioNode; kind: 'brown' | 'white'; filter: BiquadFilterNode; level: number; swayHertz: number }): void {
  const { context, destination, kind, filter, level, swayHertz } = params;
  const source = context.createBufferSource();
  source.buffer = createNoiseBuffer(context, kind);
  source.loop = true;
  const layerGain = context.createGain();
  layerGain.gain.value = level;
  const sway = context.createOscillator();
  sway.frequency.value = swayHertz;
  const swayDepth = context.createGain();
  swayDepth.gain.value = level * 0.45;
  sway.connect(swayDepth).connect(layerGain.gain);
  source.connect(filter).connect(layerGain).connect(destination);
  source.start();
  sway.start();
}

function playChirp(context: AudioContext, destination: AudioNode): void {
  const panner = context.createStereoPanner();
  panner.pan.value = randomBetween(-0.8, 0.8);
  panner.connect(destination);
  const baseHertz = randomBetween(2400, 4300);
  const notes = Math.round(randomBetween(2, 5));
  for (let note = 0; note < notes; note += 1) {
    const startsAt = context.currentTime + 0.05 + note * randomBetween(0.09, 0.18);
    const duration = randomBetween(0.05, 0.12);
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    oscillator.frequency.setValueAtTime(baseHertz * randomBetween(0.9, 1.1), startsAt);
    oscillator.frequency.exponentialRampToValueAtTime(baseHertz * randomBetween(0.75, 1.45), startsAt + duration);
    envelope.gain.setValueAtTime(0.0001, startsAt);
    envelope.gain.exponentialRampToValueAtTime(randomBetween(0.04, 0.09), startsAt + 0.012);
    envelope.gain.exponentialRampToValueAtTime(0.0001, startsAt + duration);
    oscillator.connect(envelope).connect(panner);
    oscillator.start(startsAt);
    oscillator.stop(startsAt + duration + 0.05);
  }
}

export function createAmbientSynth(): AmbientSynth {
  let context: AudioContext | undefined;
  let master: GainNode | undefined;
  let bus: GainNode | undefined;
  let analyser: AnalyserNode | undefined;
  let samples: Float32Array<ArrayBuffer> | undefined;
  let chirpTimer: number | undefined;
  let volume = 0.6;

  function scheduleChirp(): void {
    chirpTimer = window.setTimeout(() => {
      if (context !== undefined && bus !== undefined) playChirp(context, bus);
      scheduleChirp();
    }, MINIMUM_CHIRP_GAP_MS + Math.random() * CHIRP_GAP_SPREAD_MS);
  }

  function build(): void {
    context = new AudioContext();
    master = context.createGain();
    master.gain.value = 0;
    master.connect(context.destination);
    bus = context.createGain();
    bus.connect(master);
    analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    samples = new Float32Array(analyser.fftSize);
    bus.connect(analyser);
    const wind = context.createBiquadFilter();
    wind.type = 'lowpass';
    wind.frequency.value = 520;
    const stream = context.createBiquadFilter();
    stream.type = 'bandpass';
    stream.frequency.value = 1300;
    stream.Q.value = 0.5;
    connectNoiseLayer({ context, destination: bus, kind: 'brown', filter: wind, level: 0.7, swayHertz: 0.07 });
    connectNoiseLayer({ context, destination: bus, kind: 'white', filter: stream, level: 0.05, swayHertz: 0.3 });
  }

  function fadeTo(target: number): void {
    if (context === undefined || master === undefined) return;
    master.gain.cancelScheduledValues(context.currentTime);
    master.gain.setValueAtTime(master.gain.value, context.currentTime);
    master.gain.linearRampToValueAtTime(target, context.currentTime + FADE_SECONDS);
  }

  return {
    async start() {
      if (context === undefined) build();
      await context?.resume();
      fadeTo(volume * MASTER_GAIN);
      if (chirpTimer === undefined) scheduleChirp();
    },
    stop() {
      fadeTo(0);
      window.clearTimeout(chirpTimer);
      chirpTimer = undefined;
      const closing = context;
      window.setTimeout(() => { if (closing !== undefined && master?.gain.value === 0) void closing.suspend(); }, FADE_SECONDS * 1000 + 100);
    },
    setVolume(next) {
      volume = next;
      if (context !== undefined && master !== undefined && master.gain.value > 0) fadeTo(volume * MASTER_GAIN);
    },
    readRms() {
      if (analyser === undefined || samples === undefined) return 0;
      analyser.getFloatTimeDomainData(samples);
      let sum = 0;
      for (const sample of samples) sum += sample * sample;
      return Math.sqrt(sum / samples.length);
    },
    dispose() {
      window.clearTimeout(chirpTimer);
      void context?.close();
      context = undefined;
      master = undefined;
      bus = undefined;
      analyser = undefined;
    },
  };
}
