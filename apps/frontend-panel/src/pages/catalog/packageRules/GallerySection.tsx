// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { getPhotos } from '@/api/photosApi';
import { uploadPackagePhoto } from '@/api/packageRulesApi';
import { errorMessage } from '@/api/http';
import { useResource } from '@/hooks/useResource';
import { Toggle } from '@/ui/Field';
import { ImageGalleryManager } from '@/ui/ImageGalleryManager';
import { useToast } from '@/ui/Toast';

// Same limits as the photo store (productImages: 2 MB, JPEG/PNG/WebP) and the package schema (24 photos).
const LIMITS = { maximumImages: 24, maximumBytes: 2 * 1024 * 1024, acceptedTypes: ['image/jpeg', 'image/png', 'image/webp'] } as const;

type GallerySectionProps = {
  readonly packageName: string;
  readonly gallery: readonly string[];
  readonly onChange: (gallery: string[]) => void;
  readonly includesCommonPhotos: boolean;
  readonly onCommonChange: (includesCommonPhotos: boolean) => void;
};

// Photos of the package page: upload now, saved with the rest of the rules. The URL is the photo's id in the list.
export function GallerySection({ packageName, gallery, onChange, includesCommonPhotos, onCommonChange }: GallerySectionProps): ReactNode {
  const toast = useToast();
  // The count is a hint only: a failed read just hides it.
  const photos = useResource(getPhotos, []);
  const commonCount = photos.data?.common.length;
  const images = gallery.map((url, index) => ({ id: url, url, alt: `${packageName} — foto ${index + 1}` }));
  let pending = [...gallery];
  return (
    <section className="card rules-card" aria-label="Fotos do pacote">
      <ImageGalleryManager content={{ title: 'Fotos do pacote', hint: 'Aparecem na página do pacote no site, nesta ordem. Salve para publicar.' }}
        images={images} limits={LIMITS} isBusy={false}
        actions={{
          upload: async (file) => {
            try {
              const { url } = await uploadPackagePhoto(file);
              pending = [...pending, url];
              onChange(pending);
            } catch (caught) {
              toast.error(errorMessage(caught));
              throw caught;
            }
          },
          reorder: async (ids) => { onChange([...ids]); },
          remove: async (ids) => { onChange(gallery.filter((url) => !ids.includes(url))); },
        }} />
      <div className="rules-common-photos">
        <Toggle label="Incluir as fotos comuns" isChecked={includesCommonPhotos} onChange={onCommonChange} />
        <small>
          Mostra, depois das fotos do pacote, as fotos comuns da empresa (Site &gt; Fotos).
          {commonCount === undefined ? '' : commonCount === 0 ? ' Nenhuma foto comum cadastrada ainda: suba em Site > Fotos.' : ` ${commonCount === 1 ? '1 foto comum' : `${commonCount} fotos comuns`}.`}
        </small>
      </div>
    </section>
  );
}
