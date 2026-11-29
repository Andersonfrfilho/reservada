// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { useSitePresentation } from '../context/SiteContext';
import { t } from '../i18n/messages';
import { Icon } from '../showcase/components/Icon';
import { AmbientMotion } from './AmbientMotion';
import { useAmbientSound, VOLUME_STEPS } from './useAmbientSound';

const VOLUME_VISIBLE_MS = 4000;

type AutoHide = { readonly isVisible: boolean; readonly show: () => void; readonly hold: () => void; readonly release: () => void };

// Touch screens have no hover-out: the volume shows after play or a change, then hides by itself unless pointer/focus is on it.
function useAutoHide(isPlaying: boolean): AutoHide {
  const [isVisible, setIsVisible] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const isHeldRef = useRef(false);

  function schedule(): void {
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => { if (!isHeldRef.current) setIsVisible(false); }, VOLUME_VISIBLE_MS);
  }

  useEffect(() => {
    if (isPlaying) { setIsVisible(true); schedule(); } else setIsVisible(false);
    return () => clearTimeout(timerRef.current);
  }, [isPlaying]);

  return {
    isVisible,
    show: () => { setIsVisible(true); schedule(); },
    hold: () => { isHeldRef.current = true; clearTimeout(timerRef.current); setIsVisible(true); },
    release: () => { isHeldRef.current = false; schedule(); },
  };
}

function AmbientSoundControls({ isAnimated, isBirdsEnabled, audioUrl, startsAutomatically }: { readonly isAnimated: boolean; readonly isBirdsEnabled: boolean; readonly audioUrl: string | null | undefined; readonly startsAutomatically: boolean }): ReactNode {
  const { isPlaying, volumeStep, toggle, changeVolume, readRms } = useAmbientSound({ audioUrl, startsAutomatically });
  const playLabel = t(isPlaying ? 'ambient.pause' : 'ambient.play');
  const volume = useAutoHide(isPlaying);
  return (
    <>
    <AmbientMotion isActive={isPlaying && isAnimated} readRms={readRms} isBirdsEnabled={isBirdsEnabled} />
    <div className="ambient-sound" role="group" aria-label={t('ambient.group')} onPointerEnter={volume.hold} onPointerLeave={volume.release} onFocus={(event) => { if (event.target.matches(':focus-visible')) volume.hold(); }} onBlur={volume.release}>
      <button type="button" className="ambient-sound-main" aria-pressed={isPlaying} aria-label={playLabel}
        data-tip={playLabel} onClick={toggle}>
        <Icon name={isPlaying ? 'pause' : 'play'} />
      </button>
      {isPlaying && (
        <div className={volume.isVisible ? 'ambient-sound-volume' : 'ambient-sound-volume is-faded'} aria-hidden={!volume.isVisible} inert={!volume.isVisible} role="group" aria-label={t('ambient.volume', { step: volumeStep, total: VOLUME_STEPS })}>
          <button type="button" aria-label={t('ambient.volumeDown')} disabled={volumeStep <= 1} onClick={() => { changeVolume(-1); volume.show(); }}>−</button>
          <span aria-hidden="true">{'▮'.repeat(volumeStep)}{'▯'.repeat(VOLUME_STEPS - volumeStep)}</span>
          <button type="button" aria-label={t('ambient.volumeUp')} disabled={volumeStep >= VOLUME_STEPS} onClick={() => { changeVolume(1); volume.show(); }}>+</button>
        </div>
      )}
    </div>
    </>
  );
}

// Floating, off by default; nothing is drawn (and no audio is created) unless the company turned the ambience on.
export function AmbientSoundToggle(): ReactNode {
  const { ambientSound } = useSitePresentation();
  if (ambientSound?.isEnabled !== true) return null;
  return <AmbientSoundControls isAnimated={ambientSound.isAnimated !== false} isBirdsEnabled={ambientSound.isBirdsEnabled !== false} audioUrl={ambientSound.audioUrl} startsAutomatically={ambientSound.startsAutomatically === true} />;
}
