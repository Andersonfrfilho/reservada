// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useRef, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { t } from '../../i18n/messages';
import { useCarousel } from '../hooks/useCarousel';
import { buildCarouselDots } from '../carouselDots';
import type { Offer } from '../offer.types';
import { PHOTO_LABEL } from '../offerPhotos.constant';
import { Icon } from './Icon';
import { PhotoImage } from './PhotoImage';
import { PhotoPlaceholder } from './PhotoPlaceholder';

const MAX_DOTS = 5;
const PLACEHOLDER_ICON = { lodging: 'bed', event: 'glasses-toast', restaurant: 'utensils' } as const;

function flagClass(label: string): string {
  return label === PHOTO_LABEL.RESTAURANT ? 'media-flag' : 'media-flag is-common';
}

export function CardCarousel({ offer, href }: { readonly offer: Offer; readonly href: string }): ReactNode {
  const trackRef = useRef<HTMLDivElement>(null);
  const total = offer.photos.length;
  const { index, step } = useCarousel(trackRef, total);
  if (total === 0) {
    return <div className="card-carousel"><PhotoPlaceholder icon={PLACEHOLDER_ICON[offer.kind]} /></div>;
  }
  return (
    <div className="card-carousel" aria-roledescription={t('showcase.carousel.roleDescription')} aria-label={t('showcase.carousel.photosOf', { title: offer.title })}>
      <div className="carousel-track" ref={trackRef}>
        {offer.photos.map((photo, photoIndex) => (
          <Link key={`${photo.src}-${photoIndex}`} className="carousel-slide" to={href} tabIndex={photoIndex === 0 ? 0 : -1}>
            <PhotoImage src={photo.src} alt={photo.alt} fallbackIcon={PLACEHOLDER_ICON[offer.kind]} loading={photoIndex === 0 ? undefined : 'lazy'} decoding="async" width="600" height="400" />
            <span className={flagClass(photo.label)}>{photo.label}</span>
          </Link>
        ))}
      </div>
      <span className="media-count" title={t('showcase.carousel.dragHint')}><Icon name="camera" /><span>{index + 1}/{total}</span></span>
      <button type="button" className="carousel-nav is-prev" aria-label={t('showcase.carousel.previousOf', { title: offer.title })} title={t('showcase.carousel.previous')} onClick={() => step(-1)}><Icon name="chevron-left" /></button>
      <button type="button" className="carousel-nav is-next" aria-label={t('showcase.carousel.nextOf', { title: offer.title })} title={t('showcase.carousel.next')} onClick={() => step(1)}><Icon name="chevron-right" /></button>
      <div className="carousel-dots" aria-hidden="true">
        {buildCarouselDots(index, total, MAX_DOTS).map((dot) => <span key={dot.photoIndex} className={dot.isActive ? 'is-active' : dot.isEdge ? 'is-edge' : undefined} />)}
      </div>
    </div>
  );
}
