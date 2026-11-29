// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useRef, useState, type ReactNode } from 'react';

import { getAmbientAudio, removeAmbientAudio, uploadAmbientAudio } from '@/api/ambientAudioApi';
import { errorMessage } from '@/api/http';
import type { AmbientAudioState } from '@/api/types';
import { useResource } from '@/hooks/useResource';
import { FilePicker } from '@/ui/FilePicker';
import { Icon } from '@/ui/Icon';
import { useToast } from '@/ui/Toast';

const ACCEPTED_TYPES = 'audio/mpeg,audio/mp4,audio/x-m4a,audio/aac,audio/ogg,audio/opus,audio/wav,.mp3,.m4a,.aac,.ogg,.opus,.wav';
const MAXIMUM_BYTES = 8 * 1024 * 1024;
const RECOMMENDED_SECONDS = 180;

function readDurationSeconds(file: File): Promise<number | undefined> {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const probe = new Audio();
    const finish = (seconds: number | undefined): void => { URL.revokeObjectURL(objectUrl); resolve(seconds); };
    probe.addEventListener('loadedmetadata', () => finish(Number.isFinite(probe.duration) ? probe.duration : undefined), { once: true });
    probe.addEventListener('error', () => finish(undefined), { once: true });
    probe.src = objectUrl;
  });
}

// The company's own ambient track: the site plays it instead of the generated nature sound.
export function AmbientAudioEditor(): ReactNode {
  const toast = useToast();
  const resource = useResource(getAmbientAudio, []);
  const playerRef = useRef<HTMLAudioElement>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [lengthWarning, setLengthWarning] = useState<string>();
  const audioUrl = resource.data?.audioUrl ?? null;

  async function handleChange(action: () => Promise<AmbientAudioState>, successMessage: string): Promise<void> {
    setIsBusy(true);
    playerRef.current?.pause();
    try {
      resource.setData(await action());
      toast.success(successMessage);
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setIsBusy(false);
    }
  }

  async function handlePick(file: File): Promise<void> {
    if (file.size > MAXIMUM_BYTES) { toast.error('O áudio pode ter no máximo 8 MB.'); return; }
    const seconds = await readDurationSeconds(file);
    setLengthWarning(seconds !== undefined && seconds > RECOMMENDED_SECONDS ? `Este áudio tem ${Math.round(seconds / 60)} min; o ideal é um trecho de até 3 min, que se repete sem parar.` : undefined);
    await handleChange(() => uploadAmbientAudio(file), 'Áudio enviado.');
  }

  function handleTogglePreview(): void {
    const player = playerRef.current;
    if (!player) return;
    if (player.paused) void player.play().catch(() => setIsPlaying(false)); else player.pause();
  }

  return (
    <div className="ambient-audio" data-testid="ambient-audio">
      <strong>Áudio do som ambiente</strong>
      <p className="muted">MP3, M4A, AAC, OGG, Opus ou WAV, até 8 MB. Use um trecho de até 3 minutos que se repita sem parar. Sem áudio enviado, o site toca o som de natureza gerado.</p>
      <div className="brand-actions">
        <FilePicker label={audioUrl ? 'Trocar áudio' : 'Enviar áudio'} ariaLabel="Áudio do som ambiente" accept={ACCEPTED_TYPES} isDisabled={isBusy || resource.isLoading} onPick={(file) => void handlePick(file)} />
        {audioUrl ? (
          <>
            <button type="button" className="btn btn-secondary btn-small" aria-pressed={isPlaying} disabled={isBusy} onClick={handleTogglePreview}>
              <Icon name={isPlaying ? 'pause' : 'play'} />{isPlaying ? 'Pausar prévia' : 'Ouvir prévia'}
            </button>
            <button type="button" className="btn btn-secondary btn-small" disabled={isBusy} onClick={() => void handleChange(removeAmbientAudio, 'Voltou ao som gerado.')}>Usar o som gerado</button>
          </>
        ) : null}
      </div>
      {audioUrl ? <audio ref={playerRef} src={audioUrl} loop preload="none" onPlay={() => setIsPlaying(true)} onPause={() => setIsPlaying(false)} /> : null}
      {lengthWarning ? <p className="muted" role="status">{lengthWarning}</p> : null}
      {audioUrl ? <p className="muted">Áudio da empresa em uso.</p> : <p className="muted">Usando o som gerado.</p>}
    </div>
  );
}
