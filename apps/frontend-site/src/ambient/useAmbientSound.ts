// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useCallback, useEffect, useRef, useState } from 'react';

import { AUTO_START_VOLUME_STEP, decideFirstGesture } from './autoStart';
import { createAmbientPlayer } from './ambientPlayer';
import { createAmbientSynth, type AmbientSynth } from './ambientSynth';
import { createAmbientTrack } from './ambientTrack';

const STORAGE_KEY = 'reservada.ambientSound';
export const VOLUME_STEPS = 5;
const DEFAULT_VOLUME_STEP = 3;

type StoredChoice = { readonly isOn: boolean; readonly volumeStep: number };

function hasStoredChoice(): boolean {
  try { return window.localStorage.getItem(STORAGE_KEY) !== null; } catch { return false; }
}

function readChoice(): StoredChoice {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (typeof parsed === 'object' && parsed !== null && 'isOn' in parsed && 'volumeStep' in parsed) {
      const { isOn, volumeStep } = parsed;
      if (typeof isOn === 'boolean' && typeof volumeStep === 'number' && volumeStep >= 1 && volumeStep <= VOLUME_STEPS) return { isOn, volumeStep };
    }
  } catch { /* private mode or blocked storage: start from the default */ }
  return { isOn: false, volumeStep: DEFAULT_VOLUME_STEP };
}

function writeChoice(choice: StoredChoice): void {
  try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(choice)); } catch { /* the choice just is not remembered */ }
}

export type AmbientSound = {
  readonly isPlaying: boolean;
  readonly volumeStep: number;
  readonly toggle: () => void;
  readonly changeVolume: (delta: number) => void;
  readonly readRms: () => number;
};

// Plays only after a gesture (a click on the button, or the first touch/key of the visit when the company asks for a soft auto-start). A visitor who left it on gets it back at the first touch of the next visit, because browsers block sound before one.
export function useAmbientSound(params: { readonly audioUrl: string | null | undefined; readonly startsAutomatically: boolean }): AmbientSound {
  const { audioUrl, startsAutomatically } = params;
  const synthRef = useRef<AmbientSynth | undefined>(undefined);
  const [choice, setChoice] = useState<StoredChoice>(readChoice);
  const [isPlaying, setIsPlaying] = useState(false);
  const hadStoredChoiceRef = useRef(hasStoredChoice());
  const isOnRef = useRef(choice.isOn);
  const volumeStepRef = useRef(choice.volumeStep);

  const play = useCallback((volumeStep: number): void => {
    synthRef.current ??= createAmbientPlayer({ audioUrl, createTrack: (onFailure) => createAmbientTrack({ url: audioUrl ?? '', onFailure }), createSynth: createAmbientSynth });
    synthRef.current.setVolume(volumeStep / VOLUME_STEPS);
    synthRef.current.start().then(() => setIsPlaying(true), () => setIsPlaying(false));
  }, [audioUrl]);

  const pause = useCallback((): void => {
    synthRef.current?.stop();
    setIsPlaying(false);
  }, []);

  useEffect(() => {
    isOnRef.current = choice.isOn;
    volumeStepRef.current = choice.volumeStep;
    writeChoice(choice);
  }, [choice]);

  useEffect(() => {
    const gestures = ['pointerdown', 'keydown', 'touchstart'] as const;
    function disarm(): void { for (const gesture of gestures) window.removeEventListener(gesture, handleGesture); }
    function handleGesture(event: Event): void {
      if (synthRef.current !== undefined) { disarm(); return; }
      // A press on the sound button is the visitor's own choice; its click handles it.
      if (event.target instanceof Element && event.target.closest('.ambient-sound')) return;
      const action = decideFirstGesture({ isOn: isOnRef.current, hasStoredChoice: hadStoredChoiceRef.current, startsAutomatically, pathname: window.location.pathname });
      if (action === 'wait') return;
      disarm();
      if (action === 'resume') play(volumeStepRef.current);
      if (action === 'auto-start') {
        setChoice({ isOn: true, volumeStep: AUTO_START_VOLUME_STEP });
        play(AUTO_START_VOLUME_STEP);
      }
    }
    for (const gesture of gestures) window.addEventListener(gesture, handleGesture, { passive: true });
    return disarm;
  }, [play, startsAutomatically]);

  useEffect(() => {
    function handleVisibility(): void {
      if (document.hidden) synthRef.current?.stop();
      else if (isOnRef.current && synthRef.current !== undefined) play(volumeStepRef.current);
    }
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [play]);

  useEffect(() => () => synthRef.current?.dispose(), []);

  const toggle = useCallback((): void => {
    const isOn = !choice.isOn;
    setChoice({ ...choice, isOn });
    if (isOn) play(choice.volumeStep); else pause();
  }, [choice, pause, play]);

  const changeVolume = useCallback((delta: number): void => {
    const volumeStep = Math.min(VOLUME_STEPS, Math.max(1, choice.volumeStep + delta));
    setChoice({ ...choice, volumeStep });
    synthRef.current?.setVolume(volumeStep / VOLUME_STEPS);
  }, [choice]);

  const readRms = useCallback((): number => synthRef.current?.readRms() ?? 0, []);

  return { isPlaying, volumeStep: choice.volumeStep, toggle, changeVolume, readRms };
}
