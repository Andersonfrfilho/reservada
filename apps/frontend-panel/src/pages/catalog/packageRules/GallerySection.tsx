// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { getPhotos } from '@/api/photosApi';
import { uploadPackagePhoto } from '@/api/packageRulesApi';
import { errorMessage } from '@/api/http';
import { useResource } from '@/hooks/useResource';
import { ImageGalleryManager } from '@/ui/ImageGalleryManager';
import { SelectMenu } from '@/ui/SelectMenu';
import { useToast } from '@/ui/Toast';

import { choiceFor, modeOf, type CommonPhotoChoice, type CommonPhotoMode } from './commonPhotoChoice';
import { CommonPhotosPicker } from './CommonPhotosPicker';

// Same limits as the photo store (productImages: 2 MB, JPEG/PNG/WebP) and the package schema (24 photos).
const LIMITS = { maximumImages: 24, maximumBytes: 2 * 1024 * 1024, acceptedTypes: ['image/jpeg', 'image/png', 'image/webp'] } as const;

const MODE_OPTIONS = [
  { id: 'all', label: 'Todas as fotos comuns' },
  { id: 'pick', label: 'Escolher quais' },
  { id: 'none', label: 'Nenhuma' },
] as const;

type GallerySectionProps = {
  readonly packageName: string;
  readonly gallery: readonly string[];
  readonly onChange: (gallery: string[]) => void;
  readonly common: CommonPhotoChoice;
  readonly onCommonChange: (choice: CommonPhotoChoice) => void;
};

// Photos of the package page: upload now, saved with the rest of the rules. The URL is the photo's id in the list.
export function GallerySection({ packageName, gallery, onChange, common, onCommonChange }: GallerySectionProps): ReactNode {
  const toast = useToast();
  // The count is a hint only: a failed read just hides it.
  const photos = useResource(getPhotos, []);
  const commonPhotos = photos.data?.common ?? [];
  const mode = modeOf(common);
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
        <span className="rules-common-label" id="common-photos-mode-label">Fotos comuns <small>(mostradas depois das fotos do pacote)</small></span>
        <SelectMenu id="common-photos-mode" label="Fotos comuns (depois das fotos do pacote)" value={mode} options={MODE_OPTIONS}
          onChange={(next) => onCommonChange(choiceFor({ mode: next as CommonPhotoMode, photoIds: commonPhotos.map((photo) => photo.id) }))} />
        {photos.data !== undefined && commonPhotos.length === 0 ? <small>Nenhuma foto comum cadastrada ainda: suba em Site &gt; Fotos comuns.</small> : null}
        {mode === 'all' && commonPhotos.length > 0 ? <small>{commonPhotos.length === 1 ? '1 foto comum' : `${commonPhotos.length} fotos comuns`}; as que forem enviadas depois entram sozinhas.</small> : null}
        {mode === 'pick' && commonPhotos.length > 0 ? (
          <CommonPhotosPicker photos={commonPhotos} selected={common.ids ?? []} onChange={(ids) => onCommonChange({ includes: true, ids })} />
        ) : null}
      </div>
    </section>
  );
}
