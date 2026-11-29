// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { useSitePresentation } from '../context/SiteContext';
import { Icon } from '../showcase/components/Icon';
import { AmbientMotion } from './AmbientMotion';
import { useAmbientSound, VOLUME_STEPS } from './useAmbientSound';

function AmbientSoundControls({ isAnimated, audioUrl, startsAutomatically }: { readonly isAnimated: boolean; readonly audioUrl: string | null | undefined; readonly startsAutomatically: boolean }): ReactNode {
  const { isPlaying, volumeStep, toggle, changeVolume, readRms } = useAmbientSound({ audioUrl, startsAutomatically });
  return (
    <>
    <AmbientMotion isActive={isPlaying && isAnimated} readRms={readRms} />
    <div className="ambient-sound" role="group" aria-label="Som ambiente">
      <button type="button" className="ambient-sound-main" aria-pressed={isPlaying} aria-label={isPlaying ? 'Pausar o som da natureza' : 'Tocar o som da natureza'}
        data-tip={isPlaying ? 'Pausar o som da natureza' : 'Tocar o som da natureza'} onClick={toggle}>
        <Icon name={isPlaying ? 'pause' : 'play'} />
      </button>
      {isPlaying && (
        <div className="ambient-sound-volume" role="group" aria-label={`Volume ${volumeStep} de ${VOLUME_STEPS}`}>
          <button type="button" aria-label="Diminuir volume" disabled={volumeStep <= 1} onClick={() => changeVolume(-1)}>−</button>
          <span aria-hidden="true">{'▮'.repeat(volumeStep)}{'▯'.repeat(VOLUME_STEPS - volumeStep)}</span>
          <button type="button" aria-label="Aumentar volume" disabled={volumeStep >= VOLUME_STEPS} onClick={() => changeVolume(1)}>+</button>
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
  return <AmbientSoundControls isAnimated={ambientSound.isAnimated !== false} audioUrl={ambientSound.audioUrl} startsAutomatically={ambientSound.startsAutomatically === true} />;
}
