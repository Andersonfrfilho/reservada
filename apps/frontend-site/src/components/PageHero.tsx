// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { useSitePhotos } from '../context/SiteContext';

type PageHeroProps = {
  readonly eyebrow: string;
  readonly title: string;
  readonly lead: string;
  readonly isCompact?: boolean;
};

export function PageHero({ eyebrow, title, lead, isCompact = false }: PageHeroProps): ReactNode {
  const [heroPhoto] = useSitePhotos().hero;
  return (
    <section className={isCompact ? 'hero hero-compact' : 'hero'}>
      {heroPhoto !== undefined && <img className="hero-photo" src={heroPhoto} alt="" fetchPriority="high" />}
      <div className="hero-content">
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p className="hero-lead">{lead}</p>
      </div>
    </section>
  );
}
