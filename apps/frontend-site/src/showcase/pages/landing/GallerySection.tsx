// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { useSiteIdentity, useSitePhotos, useSitePresentation } from '../../../context/SiteContext';
import { focalPositionStyle, useSitePhotoDetails } from '../../../context/sitePhotoDetails';
import { t } from '../../../i18n/messages';
import { Icon } from '../../components/Icon';
import { PhotoImage } from '../../components/PhotoImage';
import { Lightbox } from '../../components/Lightbox';
import { PHOTO_LABEL } from '../../offerPhotos.constant';

export function GallerySection(): ReactNode {
  const [openIndex, setOpenIndex] = useState<number | undefined>(undefined);
  const { name } = useSiteIdentity();
  const { gallery } = useSitePhotos();
  const galleryTitle = useSitePresentation().gallery.title;
  const details = useSitePhotoDetails().gallery;
  if (gallery.length === 0) return null;
  const photos = gallery.map((src, index) => ({ src, alt: details[index]?.altText || t('landing.gallery.photoOf', { number: index + 1, name }), label: PHOTO_LABEL.GALLERY }));
  return (
    <section className="section section-gallery" aria-labelledby="gallery-title" data-preview-field="photos.gallery">
      <div className="section-head" data-reveal="">
        {galleryTitle === '' && <span className="eyebrow-dark">{t('landing.gallery.eyebrow')}</span>}
        <h2 id="gallery-title">{galleryTitle === '' ? t('landing.gallery.title', { name }) : galleryTitle}</h2>
      </div>
      <div className="gallery" id="gallery">
        {photos.map((photo, index) => (
          <button key={photo.src} type="button" className="gallery-item" data-reveal="" aria-label={t('landing.gallery.openPhoto', { number: index + 1 })} onClick={() => setOpenIndex(index)}>
            <PhotoImage src={photo.src} alt={photo.alt} style={focalPositionStyle(details[index])} loading="lazy" decoding="async" />
            <Icon name="expand" />
          </button>
        ))}
      </div>
      {openIndex !== undefined && <Lightbox photos={photos} index={openIndex} onIndexChange={setOpenIndex} onClose={() => setOpenIndex(undefined)} />}
    </section>
  );
}
