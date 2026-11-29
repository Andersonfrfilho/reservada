// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { AmbientSynth } from './ambientSynth';

export type AmbientPlayerParams = {
  // The company's own track (public media URL); empty plays the generated sound.
  readonly audioUrl: string | null | undefined;
  // `onFailure` is called when the track breaks after it started (network drop, undecodable file).
  readonly createTrack: (onFailure: () => void) => AmbientSynth;
  readonly createSynth: () => AmbientSynth;
};

// One player for the page: the company's track when there is one, the generated ambience when there is none or the track fails to load or play.
export function createAmbientPlayer(params: AmbientPlayerParams): AmbientSynth {
  let volume = 0.6;
  let isRunning = false;
  let synth: AmbientSynth | undefined;
  const track = params.audioUrl ? params.createTrack(handleTrackFailure) : undefined;
  let active: AmbientSynth | undefined = track;

  function switchToSynth(): AmbientSynth {
    track?.dispose();
    synth ??= params.createSynth();
    synth.setVolume(volume);
    active = synth;
    return synth;
  }

  function handleTrackFailure(): void {
    if (active !== track) return;
    const next = switchToSynth();
    if (isRunning) next.start().catch(() => undefined);
  }

  function current(): AmbientSynth {
    active ??= switchToSynth();
    return active;
  }

  return {
    async start() {
      isRunning = true;
      const player = current();
      try {
        await player.start();
      } catch (error) {
        if (player !== track) throw error;
        await switchToSynth().start();
      }
    },
    stop() {
      isRunning = false;
      active?.stop();
    },
    setVolume(next) {
      volume = next;
      active?.setVolume(next);
    },
    readRms: () => active?.readRms() ?? 0,
    dispose() {
      track?.dispose();
      synth?.dispose();
    },
  };
}
