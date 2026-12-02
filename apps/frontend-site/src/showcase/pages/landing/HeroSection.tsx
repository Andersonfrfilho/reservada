// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { t } from '../../../i18n/messages';
import { Icon } from '../../components/Icon';
import { BrandImage } from '../../../components/BrandImage';
import { useSiteIdentity, useSitePhotos, useSitePresentation } from '../../../context/SiteContext';
import { focalPositionStyle, useSitePhotoDetails } from '../../../context/sitePhotoDetails';

export function HeroSection(): ReactNode {
  const { name, tagline, placeLabel } = useSiteIdentity();
  const [heroPhoto] = useSitePhotos().hero;
  const [heroDetail] = useSitePhotoDetails().hero;
  const { heroHighlights } = useSitePresentation();
  return (
    <section className="hero on-dark" data-preview-field="photos.hero">
      {heroPhoto !== undefined && <img className="hero-photo" src={heroPhoto} alt="" style={focalPositionStyle(heroDetail)} fetchPriority="high" decoding="async" />}
      <div className="hero-text">
        {placeLabel !== '' && <span className="eyebrow hero-anim" data-preview-field="place"><Icon name="map-pin" />{placeLabel}</span>}
        <h1 className="hero-anim">{name}</h1>
        {tagline !== '' && <p className="hero-lead hero-anim" data-preview-field="tagline">{tagline}</p>}
        {heroHighlights.length > 0 && (
          <ul className="hero-facts hero-anim" data-preview-field="heroHighlights">
            {heroHighlights.map((highlight) => (
              <li key={highlight.label}>{highlight.icon !== undefined && <Icon name={highlight.icon} />}{highlight.label}</li>
            ))}
          </ul>
        )}
        <div className="hero-actions hero-anim">
          <Link className="btn btn-light" to={{ hash: '#disponibilidade' }}><Icon name="calendar" />{t('landing.hero.viewDates')}</Link>
        </div>
      </div>
      <BrandImage variant="light" tone="photo" className="hero-logo hero-anim" alt={t('landing.hero.logoAlt', { name })} />
    </section>
  );
}
