// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { Link } from 'react-router-dom';

import { movePhotos, removePhotos, reorderPhotos, type PhotoKind, type SitePhoto } from '@/api/photosApi';
import { ImageGalleryManager, type GalleryImage } from '@/ui/ImageGalleryManager';

import { PHOTO_ACCEPTED_TYPES, PHOTO_BYTES_LIMIT, usePhotoAreaActions } from './usePhotoAreaActions';

// Same limits as the API (sitePhotos.service: 5 in the opening, 24 in the gallery, 12 for the restaurant; productImages: 2 MB, PNG/WebP/JPEG). The common photos have their own page.
const AREAS: readonly { kind: PhotoKind; title: string; hint: string; maximum: number; moveLabel: string; moveTo: PhotoKind }[] = [
  { kind: 'hero', title: 'Abertura', hint: 'A primeira foto é o fundo do topo do site. Sem foto, o topo fica só com a cor da marca.', maximum: 5, moveLabel: 'Mover para a Galeria', moveTo: 'gallery' },
  { kind: 'gallery', title: 'Galeria', hint: 'Aparece na landing, abaixo das ofertas. Sem fotos, a galeria some do site.', maximum: 24, moveLabel: 'Mover para a Abertura', moveTo: 'hero' },
  { kind: 'restaurant', title: 'Restaurante', hint: 'Aparece na seção do restaurante, na página dele e no cardápio da mesa (QR code). Sem fotos, a seção usa as da galeria.', maximum: 12, moveLabel: 'Mover para a Galeria', moveTo: 'gallery' },
];

export function toGalleryImage(params: { readonly photo: SitePhoto; readonly title: string; readonly position: number }): GalleryImage {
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
  const { resource, isBusy, handleChange, handleUpload, startEditing, editorDialog } = usePhotoAreaActions({ onChange });
  const commonCount = resource.data?.common.length;

  return (
    <section className="card">
      <h2>Fotos</h2>
      {AREAS.map((area) => {
        const photos = resource.data?.[area.kind] ?? [];
        return (
          <div key={area.kind} className="is-preview-area" data-preview-field={PREVIEW_FIELD[area.kind]}>
            <ImageGalleryManager content={{ title: area.title, hint: area.hint }} isBusy={isBusy || resource.isLoading}
              images={photos.map((photo, index) => toGalleryImage({ photo, title: area.title, position: index + 1 }))}
              limits={{ maximumImages: area.maximum, maximumBytes: PHOTO_BYTES_LIMIT, acceptedTypes: PHOTO_ACCEPTED_TYPES }}
              actions={{
                upload: (file) => handleUpload({ kind: area.kind, file }),
                reorder: (ids) => handleChange(() => reorderPhotos({ kind: area.kind, ids }), 'Ordem salva.'),
                remove: (ids) => handleChange(() => removePhotos({ kind: area.kind, ids }), ids.length === 1 ? 'Foto removida.' : 'Fotos removidas.'),
                moveTo: { label: area.moveLabel, run: (ids) => handleChange(() => movePhotos({ kind: area.kind, to: area.moveTo, ids }), 'Fotos movidas.') },
                onEdit: (image) => { const photo = photos.find((entry) => entry.id === image.id); if (photo) startEditing({ kind: area.kind, photo }); },
              }} />
          </div>
        );
      })}
      <p className="hint" data-preview-field={PREVIEW_FIELD.common}>
        Fotos que valem para vários pacotes (como as paisagens ao redor) ficam em <Link to="/fotos-comuns">Fotos comuns</Link>{commonCount === undefined ? '' : ` (${commonCount} ${commonCount === 1 ? 'foto' : 'fotos'})`}.
      </p>
      {editorDialog}
    </section>
  );
}
