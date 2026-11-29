// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { useSitePresentation } from '../context/SiteContext';
import { t } from '../i18n/messages';
import { Icon } from '../showcase/components/Icon';
import { AmbientMotion } from './AmbientMotion';
import { useAmbientSound, VOLUME_STEPS } from './useAmbientSound';

function AmbientSoundControls({ isAnimated, isBirdsEnabled, audioUrl, startsAutomatically }: { readonly isAnimated: boolean; readonly isBirdsEnabled: boolean; readonly audioUrl: string | null | undefined; readonly startsAutomatically: boolean }): ReactNode {
  const { isPlaying, volumeStep, toggle, changeVolume, readRms } = useAmbientSound({ audioUrl, startsAutomatically });
  const playLabel = t(isPlaying ? 'ambient.pause' : 'ambient.play');
  return (
    <>
    <AmbientMotion isActive={isPlaying && isAnimated} readRms={readRms} isBirdsEnabled={isBirdsEnabled} />
    <div className="ambient-sound" role="group" aria-label={t('ambient.group')}>
      <button type="button" className="ambient-sound-main" aria-pressed={isPlaying} aria-label={playLabel}
        data-tip={playLabel} onClick={toggle}>
        <Icon name={isPlaying ? 'pause' : 'play'} />
      </button>
      {isPlaying && (
        <div className="ambient-sound-volume" role="group" aria-label={t('ambient.volume', { step: volumeStep, total: VOLUME_STEPS })}>
          <button type="button" aria-label={t('ambient.volumeDown')} disabled={volumeStep <= 1} onClick={() => changeVolume(-1)}>−</button>
          <span aria-hidden="true">{'▮'.repeat(volumeStep)}{'▯'.repeat(VOLUME_STEPS - volumeStep)}</span>
          <button type="button" aria-label={t('ambient.volumeUp')} disabled={volumeStep >= VOLUME_STEPS} onClick={() => changeVolume(1)}>+</button>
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
