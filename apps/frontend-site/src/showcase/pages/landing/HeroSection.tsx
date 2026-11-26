// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { Icon } from '../../components/Icon';
import { BrandImage } from '../../../components/BrandImage';
import { WhatsAppAlt } from '../../components/WhatsAppAlt';
import { useSiteIdentity, useSitePhotos, useSitePresentation } from '../../../context/SiteContext';
import { useWhatsAppUrl } from '../../hooks/useWhatsAppUrl';

export function HeroSection(): ReactNode {
  const whatsAppUrl = useWhatsAppUrl();
  const { name, tagline, placeLabel } = useSiteIdentity();
  const [heroPhoto] = useSitePhotos().hero;
  const { heroHighlights } = useSitePresentation();
  return (
    <section className="hero on-dark">
      {heroPhoto !== undefined && <img className="hero-photo" src={heroPhoto} alt="" fetchPriority="high" decoding="async" />}
      <div className="hero-text">
        {placeLabel !== '' && <span className="eyebrow hero-anim"><Icon name="map-pin" />{placeLabel}</span>}
        <h1 className="hero-anim">{name}</h1>
        {tagline !== '' && <p className="hero-lead hero-anim">{tagline}</p>}
        {heroHighlights.length > 0 && (
          <ul className="hero-facts hero-anim">
            {heroHighlights.map((highlight) => (
              <li key={highlight.label}>{highlight.icon !== undefined && <Icon name={highlight.icon} />}{highlight.label}</li>
            ))}
          </ul>
        )}
        <div className="hero-actions hero-anim">
          <Link className="btn btn-light" to={{ hash: '#disponibilidade' }}><Icon name="calendar" />Ver datas e reservar</Link>
          {whatsAppUrl !== undefined && (
            <a className="btn btn-ghost-light" href={whatsAppUrl} target="_blank" rel="noreferrer"><Icon name="message" />Conversar</a>
          )}
          <WhatsAppAlt isLight />
        </div>
      </div>
      <BrandImage variant="light" className="hero-logo hero-anim" alt={`Logotipo de ${name}`} />
    </section>
  );
}
