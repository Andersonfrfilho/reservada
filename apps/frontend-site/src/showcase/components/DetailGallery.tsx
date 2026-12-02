// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { t } from '../../i18n/messages';
import type { OfferPhoto } from '../offer.types';
import { PHOTO_LABEL } from '../offerPhotos.constant';
import { Icon } from './Icon';
import { Lightbox } from './Lightbox';
import { PhotoImage } from './PhotoImage';
import { PhotoPlaceholder } from './PhotoPlaceholder';

const MOSAIC_SIZE = 5;

function labelClass(label: string): string {
  return label === PHOTO_LABEL.RESTAURANT ? 'mosaic-label' : 'mosaic-label is-common';
}

// the prototype galleryHtml: mosaic of five, "Ver as N fotos", lightbox.
const PLACEHOLDER_ICON = { lodging: 'bed', event: 'glasses-toast', restaurant: 'utensils' } as const;

export function DetailGallery({ photos, kind = 'lodging' }: { readonly photos: readonly OfferPhoto[]; readonly kind?: keyof typeof PLACEHOLDER_ICON }): ReactNode {
  const [openIndex, setOpenIndex] = useState<number | undefined>(undefined);
  if (photos.length === 0) return <div className="mosaic mosaic-empty" id="detailGallery"><PhotoPlaceholder icon={PLACEHOLDER_ICON[kind]} /></div>;
  return (
    <>
      <div className={`mosaic mosaic-count-${Math.min(photos.length, 4)}`} id="detailGallery">
        {photos.map((photo, index) => (
          <button key={`${photo.src}-${index}`} type="button" className="mosaic-item" aria-label={t('showcase.gallery.openPhoto', { number: index + 1, alt: photo.alt })} onClick={() => setOpenIndex(index)}>
            <PhotoImage src={photo.src} alt={photo.alt} fallbackIcon={PLACEHOLDER_ICON[kind]} {...(index === 0 ? { fetchPriority: 'high' as const } : { loading: 'lazy' as const })} decoding="async" />
            <span className={labelClass(photo.label)}>{photo.label}</span>
          </button>
        ))}
        {photos.length > MOSAIC_SIZE && (
          <button type="button" className="btn btn-light mosaic-more" onClick={() => setOpenIndex(0)}><Icon name="camera" /><span>{t('showcase.gallery.seeAll', { count: photos.length })}</span></button>
        )}
      </div>
      {openIndex !== undefined && <Lightbox photos={photos} index={openIndex} onIndexChange={setOpenIndex} onClose={() => setOpenIndex(undefined)} />}
    </>
  );
}
