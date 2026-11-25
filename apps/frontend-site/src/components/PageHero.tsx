// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

type PageHeroProps = {
  readonly eyebrow: string;
  readonly title: string;
  readonly lead: string;
  readonly isCompact?: boolean;
};

export function PageHero({ eyebrow, title, lead, isCompact = false }: PageHeroProps): ReactNode {
  return (
    <section className={isCompact ? 'hero hero-compact' : 'hero'}>
      <img className="hero-photo" src={`${import.meta.env.BASE_URL}photos/hero.webp`} alt="" width="1600" height="1200" fetchPriority="high" />
      <div className="hero-content">
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p className="hero-lead">{lead}</p>
      </div>
    </section>
  );
}
