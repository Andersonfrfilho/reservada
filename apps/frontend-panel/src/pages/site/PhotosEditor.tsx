// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import type { ImageEditMetadata, ImageEditResult } from '@adatechnology/image-editor-ui';

import { getPhotos, movePhotos, removePhotos, reorderPhotos, revertPhoto, saveEditedPhoto, uploadPhoto, type PhotoKind, type SitePhoto, type SitePhotos } from '@/api/photosApi';
import { errorMessage } from '@/api/http';
import { useResource } from '@/hooks/useResource';
import { ImageGalleryManager, type GalleryImage } from '@/ui/ImageGalleryManager';
import { PhotoEditorDialog, resultToFile } from '@/ui/PhotoEditorDialog';
import { useToast } from '@/ui/Toast';

const BYTES_PER_MEGABYTE = 1024 * 1024;
const ACCEPTED_TYPES = ['image/png', 'image/webp', 'image/jpeg'] as const;
// Same limits as the API (sitePhotos.service: 5 in the opening, 24 in the gallery, 12 for the restaurant, 24 common; productImages: 2 MB, PNG/WebP/JPEG).
const AREAS: readonly { kind: PhotoKind; title: string; hint: string; maximum: number; moveLabel: string; moveTo: PhotoKind }[] = [
  { kind: 'hero', title: 'Abertura', hint: 'A primeira foto é o fundo do topo do site. Sem foto, o topo fica só com a cor da marca.', maximum: 5, moveLabel: 'Mover para a Galeria', moveTo: 'gallery' },
  { kind: 'gallery', title: 'Galeria', hint: 'Aparece na landing, abaixo das ofertas. Sem fotos, a galeria some do site.', maximum: 24, moveLabel: 'Mover para a Abertura', moveTo: 'hero' },
  { kind: 'restaurant', title: 'Restaurante', hint: 'Aparece na seção do restaurante, na página dele e no cardápio da mesa (QR code). Sem fotos, a seção usa as da galeria.', maximum: 12, moveLabel: 'Mover para a Galeria', moveTo: 'gallery' },
  { kind: 'common', title: 'Fotos comuns', hint: 'Aparecem no detalhe dos pacotes que tiverem a opção ligada', maximum: 24, moveLabel: 'Mover para a Galeria', moveTo: 'gallery' },
];

function toGalleryImage(params: { readonly photo: SitePhoto; readonly title: string; readonly position: number }): GalleryImage {
  const { photo } = params;
  return {
    id: photo.id, url: photo.url, alt: photo.altText || `${params.title}, foto ${params.position}`, isEdited: photo.isEdited,
    objectPosition: `${photo.focalPoint.x * 100}% ${photo.focalPoint.y * 100}%`,
  };
}

type PhotosEditorProps = { readonly onChange?: () => void };

// Each area has its own preview key (the site marks the opening and the gallery separately), so the preview scrolls to the one being edited.
const PREVIEW_FIELD: Record<PhotoKind, string> = { hero: 'photos.hero', gallery: 'photos.gallery', restaurant: 'restaurant', common: 'photos.common' };

export function PhotosEditor({ onChange }: PhotosEditorProps): ReactNode {
  const toast = useToast();
  const resource = useResource(getPhotos, []);
  const [isBusy, setIsBusy] = useState(false);
  const [editing, setEditing] = useState<{ kind: PhotoKind; photo: SitePhoto }>();

  // Reports the failure to the owner and rethrows, so the gallery can keep its selection or mark the file as not sent.
  async function handleChange(action: () => Promise<SitePhotos>, successMessage: string | undefined): Promise<void> {
    setIsBusy(true);
    try {
      resource.setData(await action());
      onChange?.();
      if (successMessage !== undefined) toast.success(successMessage);
    } catch (caught) {
      toast.error(errorMessage(caught));
      throw caught;
    } finally {
      setIsBusy(false);
    }
  }

  async function handleUpload(params: { readonly kind: PhotoKind; readonly file: File }): Promise<void> {
    resource.setData(await uploadPhoto(params));
    onChange?.();
  }

  async function handleSaveEdit(result: ImageEditResult): Promise<void> {
    if (!editing) return;
    await handleChange(() => saveEditedPhoto({ kind: editing.kind, id: editing.photo.id, file: resultToFile(result, 'foto'), edit: result.metadata }), 'Nova versão da foto salva.');
    setEditing(undefined);
  }

  async function handleRevert(): Promise<void> {
    if (!editing) return;
    await handleChange(() => revertPhoto({ kind: editing.kind, id: editing.photo.id }), 'A foto voltou ao original.');
    setEditing(undefined);
  }

  return (
    <section className="card">
      <h2>Fotos</h2>
      {AREAS.map((area) => {
        const photos = resource.data?.[area.kind] ?? [];
        return (
          <div key={area.kind} className="is-preview-area" data-preview-field={PREVIEW_FIELD[area.kind]}>
            <ImageGalleryManager content={{ title: area.title, hint: area.hint }} isBusy={isBusy || resource.isLoading}
              images={photos.map((photo, index) => toGalleryImage({ photo, title: area.title, position: index + 1 }))}
              limits={{ maximumImages: area.maximum, maximumBytes: 2 * BYTES_PER_MEGABYTE, acceptedTypes: ACCEPTED_TYPES }}
              actions={{
                upload: (file) => handleUpload({ kind: area.kind, file }),
                reorder: (ids) => handleChange(() => reorderPhotos({ kind: area.kind, ids }), 'Ordem salva.'),
                remove: (ids) => handleChange(() => removePhotos({ kind: area.kind, ids }), ids.length === 1 ? 'Foto removida.' : 'Fotos removidas.'),
                moveTo: { label: area.moveLabel, run: (ids) => handleChange(() => movePhotos({ kind: area.kind, to: area.moveTo, ids }), 'Fotos movidas.') },
                onEdit: (image) => { const photo = photos.find((entry) => entry.id === image.id); if (photo) setEditing({ kind: area.kind, photo }); },
              }} />
          </div>
        );
      })}
      {editing ? (
        <PhotoEditorDialog
          source={editing.photo.originalUrl} use={editing.kind} initialEdit={(editing.photo.edit as ImageEditMetadata | null) ?? undefined} isSaving={isBusy}
          onSave={(result) => void handleSaveEdit(result).catch(() => undefined)} onClose={() => setEditing(undefined)}
          {...(editing.photo.isEdited ? { onRevertToOriginal: () => void handleRevert().catch(() => undefined) } : {})}
        />
      ) : null}
    </section>
  );
}
