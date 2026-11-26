// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { Icon } from '../../components/Icon';
import { Lightbox } from '../../components/Lightbox';
import { GALLERY_PHOTOS } from '../../offerPhotos.constant';

export function GallerySection(): ReactNode {
  const [openIndex, setOpenIndex] = useState<number | undefined>(undefined);
  return (
    <section className="section section-gallery" aria-labelledby="gallery-title">
      <div className="section-head" data-reveal="">
        <span className="eyebrow-dark">Galeria</span>
        <h2 id="gallery-title">Um pouquinho do sítio</h2>
      </div>
      <div className="gallery" id="gallery">
        {GALLERY_PHOTOS.map((photo, index) => (
          <button key={photo.src} type="button" className="gallery-item" data-reveal="" aria-label={`Abrir foto: ${photo.alt}`} onClick={() => setOpenIndex(index)}>
            <img src={photo.src} alt={photo.alt} loading="lazy" decoding="async" />
            <Icon name="expand" />
          </button>
        ))}
      </div>
      {openIndex !== undefined && <Lightbox photos={GALLERY_PHOTOS} index={openIndex} onIndexChange={setOpenIndex} onClose={() => setOpenIndex(undefined)} />}
    </section>
  );
}
