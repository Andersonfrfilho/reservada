// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useRef, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { useCarousel } from '../hooks/useCarousel';
import type { Offer } from '../offer.types';
import { PHOTO_LABEL } from '../offerPhotos.constant';
import { Icon } from './Icon';
import { PhotoImage } from './PhotoImage';
import { PhotoPlaceholder } from './PhotoPlaceholder';

const MAX_DOTS = 5;
const PLACEHOLDER_ICON = { lodging: 'bed', event: 'party', restaurant: 'utensils' } as const;

function flagClass(label: string): string {
  return label === PHOTO_LABEL.RESTAURANT ? 'media-flag' : 'media-flag is-common';
}

export function CardCarousel({ offer, href }: { readonly offer: Offer; readonly href: string }): ReactNode {
  const trackRef = useRef<HTMLDivElement>(null);
  const total = offer.photos.length;
  const { index, step } = useCarousel(trackRef, total);
  const activeDot = Math.min(index, MAX_DOTS - 1);
  if (total === 0) {
    return <div className="card-carousel"><PhotoPlaceholder icon={PLACEHOLDER_ICON[offer.kind]} /></div>;
  }
  return (
    <div className="card-carousel" aria-roledescription="carrossel" aria-label={`Fotos de ${offer.title}`}>
      <div className="carousel-track" ref={trackRef}>
        {offer.photos.map((photo, photoIndex) => (
          <Link key={`${photo.src}-${photoIndex}`} className="carousel-slide" to={href} tabIndex={photoIndex === 0 ? 0 : -1}>
            <PhotoImage src={photo.src} alt={photo.alt} fallbackIcon={PLACEHOLDER_ICON[offer.kind]} loading={photoIndex === 0 ? undefined : 'lazy'} decoding="async" width="600" height="400" />
            <span className={flagClass(photo.label)}>{photo.label}</span>
          </Link>
        ))}
      </div>
      <span className="media-count" title="Arraste a foto ou use as setas para ver as outras"><Icon name="camera" /><span>{index + 1}/{total}</span></span>
      <button type="button" className="carousel-nav is-prev" aria-label={`Foto anterior de ${offer.title}`} title="Foto anterior" onClick={() => step(-1)}><Icon name="chevron-left" /></button>
      <button type="button" className="carousel-nav is-next" aria-label={`Próxima foto de ${offer.title}`} title="Próxima foto" onClick={() => step(1)}><Icon name="chevron-right" /></button>
      <div className="carousel-dots" aria-hidden="true">
        {Array.from({ length: Math.min(total, MAX_DOTS) }, (_, dotIndex) => <span key={dotIndex} className={dotIndex === activeDot ? 'is-active' : undefined} />)}
      </div>
    </div>
  );
}
