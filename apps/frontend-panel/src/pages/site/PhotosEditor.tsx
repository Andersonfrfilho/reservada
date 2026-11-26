// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useRef, useState, type ReactNode } from 'react';

import { getPhotos, removePhoto, reorderPhotos, uploadPhoto, type PhotoKind, type SitePhoto, type SitePhotos } from '@/api/photosApi';
import { errorMessage } from '@/api/http';
import { useResource } from '@/hooks/useResource';
import { useToast } from '@/ui/Toast';

const AREAS: readonly { kind: PhotoKind; title: string; hint: string }[] = [
  { kind: 'hero', title: 'Foto de abertura', hint: 'A primeira foto é o fundo do topo do site. Sem foto, o topo fica só com a cor da marca.' },
  { kind: 'gallery', title: 'Galeria', hint: 'Aparece na landing, abaixo das ofertas. Sem fotos, a galeria some do site.' },
];
const ACCEPTED_TYPES = 'image/png,image/webp,image/jpeg';

type PhotoAreaProps = {
  area: (typeof AREAS)[number];
  photos: SitePhoto[];
  isBusy: boolean;
  onAdd: (kind: PhotoKind, file: File) => void;
  onMove: (kind: PhotoKind, index: number, direction: -1 | 1) => void;
  onRemove: (kind: PhotoKind, id: string) => void;
};

function PhotoArea({ area, photos, isBusy, onAdd, onMove, onRemove }: PhotoAreaProps): ReactNode {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <div className="photo-area">
      <h3>{area.title}</h3>
      <p className="hint">{area.hint}</p>
      <ul className="photo-list">
        {photos.map((photo, index) => (
          <li key={photo.id} className="photo-item">
            <img src={photo.url} alt={`${area.title}, foto ${index + 1}`} />
            <div className="photo-actions">
              <button type="button" className="btn" disabled={isBusy || index === 0} aria-label={`Mover ${area.title}, foto ${index + 1}, para antes`} onClick={() => onMove(area.kind, index, -1)}>←</button>
              <button type="button" className="btn" disabled={isBusy || index === photos.length - 1} aria-label={`Mover ${area.title}, foto ${index + 1}, para depois`} onClick={() => onMove(area.kind, index, 1)}>→</button>
              <button type="button" className="btn" disabled={isBusy} aria-label={`Remover ${area.title}, foto ${index + 1}`} onClick={() => onRemove(area.kind, photo.id)}>Remover</button>
            </div>
          </li>
        ))}
      </ul>
      <button type="button" className="btn" disabled={isBusy} onClick={() => inputRef.current?.click()}>Enviar foto</button>
      <input ref={inputRef} type="file" accept={ACCEPTED_TYPES} hidden aria-label={`Enviar foto: ${area.title}`}
        onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) onAdd(area.kind, file); }} />
    </div>
  );
}

export function PhotosEditor(): ReactNode {
  const toast = useToast();
  const resource = useResource(getPhotos, []);
  const [isBusy, setIsBusy] = useState(false);

  async function handleChange(action: () => Promise<SitePhotos>, successMessage: string): Promise<void> {
    setIsBusy(true);
    try {
      resource.setData(await action());
      toast.success(successMessage);
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setIsBusy(false);
    }
  }

  function handleMove(kind: PhotoKind, index: number, direction: -1 | 1): void {
    const ids = (resource.data?.[kind] ?? []).map((photo) => photo.id);
    const target = index + direction;
    const moved = ids[index];
    const swapped = ids[target];
    if (moved === undefined || swapped === undefined) return;
    ids[index] = swapped;
    ids[target] = moved;
    void handleChange(() => reorderPhotos({ kind, ids }), 'Ordem salva.');
  }

  return (
    <section className="card">
      <h2>Fotos</h2>
      <p className="hint">PNG, WebP ou JPEG, até 2 MB cada. As fotos são da empresa: o site só mostra o que for enviado aqui.</p>
      {AREAS.map((area) => (
        <PhotoArea key={area.kind} area={area} photos={resource.data?.[area.kind] ?? []} isBusy={isBusy || resource.isLoading}
          onAdd={(kind, file) => void handleChange(() => uploadPhoto({ kind, file }), 'Foto enviada.')} onMove={handleMove}
          onRemove={(kind, id) => void handleChange(() => removePhoto({ kind, id }), 'Foto removida.')} />
      ))}
    </section>
  );
}
