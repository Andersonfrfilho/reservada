// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import type { OfferPhoto } from '../offer.types';
import { PHOTO_LABEL } from '../offerPhotos.constant';
import { Icon } from './Icon';
import { Lightbox } from './Lightbox';

const MOSAIC_SIZE = 5;

function labelClass(label: string): string {
  if (label === PHOTO_LABEL.ILLUSTRATIVE) return 'mosaic-label is-illustrative';
  return label === PHOTO_LABEL.RESTAURANT ? 'mosaic-label' : 'mosaic-label is-common';
}

// docs/preview/assets/detail.js galleryHtml: mosaic of five, "Ver as N fotos", lightbox.
export function DetailGallery({ photos }: { readonly photos: readonly OfferPhoto[] }): ReactNode {
  const [openIndex, setOpenIndex] = useState<number | undefined>(undefined);
  return (
    <>
      <div className="mosaic" id="detailGallery">
        {photos.map((photo, index) => (
          <button key={`${photo.src}-${index}`} type="button" className="mosaic-item" aria-label={`Abrir foto ${index + 1}: ${photo.alt}`} onClick={() => setOpenIndex(index)}>
            <img src={photo.src} alt={photo.alt} {...(index === 0 ? { fetchPriority: 'high' as const } : { loading: 'lazy' as const })} decoding="async" />
            <span className={labelClass(photo.label)}>{photo.label}</span>
          </button>
        ))}
        {photos.length > MOSAIC_SIZE && (
          <button type="button" className="btn btn-light mosaic-more" onClick={() => setOpenIndex(0)}><Icon name="camera" /><span>Ver as {photos.length} fotos</span></button>
        )}
      </div>
      <p className="mosaic-note"><Icon name="camera" /><span>Fotos marcadas “Na Sede” ou “No sítio” mostram áreas comuns, não a unidade.</span></p>
      {openIndex !== undefined && <Lightbox photos={photos} index={openIndex} onIndexChange={setOpenIndex} onClose={() => setOpenIndex(undefined)} />}
    </>
  );
}
