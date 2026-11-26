// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { getPhotos, movePhotos, removePhotos, reorderPhotos, uploadPhoto, type PhotoKind, type SitePhoto, type SitePhotos } from '@/api/photosApi';
import { errorMessage } from '@/api/http';
import { useResource } from '@/hooks/useResource';
import { ImageGalleryManager, type GalleryImage } from '@/ui/ImageGalleryManager';
import { useToast } from '@/ui/Toast';

const BYTES_PER_MEGABYTE = 1024 * 1024;
const ACCEPTED_TYPES = ['image/png', 'image/webp', 'image/jpeg'] as const;
// Same limits as the API (sitePhotos.service: 5 in the opening, 24 in the gallery; productImages: 2 MB, PNG/WebP/JPEG).
const AREAS: readonly { kind: PhotoKind; title: string; hint: string; maximum: number; moveLabel: string; moveTo: PhotoKind }[] = [
  { kind: 'hero', title: 'Abertura', hint: 'A primeira foto é o fundo do topo do site. Sem foto, o topo fica só com a cor da marca.', maximum: 5, moveLabel: 'Mover para a Galeria', moveTo: 'gallery' },
  { kind: 'gallery', title: 'Galeria', hint: 'Aparece na landing, abaixo das ofertas. Sem fotos, a galeria some do site.', maximum: 24, moveLabel: 'Mover para a Abertura', moveTo: 'hero' },
];

function toGalleryImage(params: { readonly photo: SitePhoto; readonly title: string; readonly position: number }): GalleryImage {
  return { id: params.photo.id, url: params.photo.url, alt: `${params.title}, foto ${params.position}` };
}

export function PhotosEditor(): ReactNode {
  const toast = useToast();
  const resource = useResource(getPhotos, []);
  const [isBusy, setIsBusy] = useState(false);

  // Reports the failure to the owner and rethrows, so the gallery can keep its selection or mark the file as not sent.
  async function handleChange(action: () => Promise<SitePhotos>, successMessage: string | undefined): Promise<void> {
    setIsBusy(true);
    try {
      resource.setData(await action());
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
  }

  return (
    <section className="card" data-preview-field="photos">
      <h2>Fotos</h2>
      {AREAS.map((area) => {
        const photos = resource.data?.[area.kind] ?? [];
        return (
          <ImageGalleryManager key={area.kind} content={{ title: area.title, hint: area.hint }} isBusy={isBusy || resource.isLoading}
            images={photos.map((photo, index) => toGalleryImage({ photo, title: area.title, position: index + 1 }))}
            limits={{ maximumImages: area.maximum, maximumBytes: 2 * BYTES_PER_MEGABYTE, acceptedTypes: ACCEPTED_TYPES }}
            actions={{
              upload: (file) => handleUpload({ kind: area.kind, file }),
              reorder: (ids) => handleChange(() => reorderPhotos({ kind: area.kind, ids }), 'Ordem salva.'),
              remove: (ids) => handleChange(() => removePhotos({ kind: area.kind, ids }), ids.length === 1 ? 'Foto removida.' : 'Fotos removidas.'),
              moveTo: { label: area.moveLabel, run: (ids) => handleChange(() => movePhotos({ kind: area.kind, to: area.moveTo, ids }), 'Fotos movidas.') },
            }} />
        );
      })}
    </section>
  );
}
