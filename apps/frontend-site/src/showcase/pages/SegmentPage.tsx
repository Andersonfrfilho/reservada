// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

import type { SiteSegment } from '../../api/types';
import { useSiteName } from '../../context/SiteContext';
import { t } from '../../i18n/messages';
import { ArticleSkeleton } from '../components/ArticleSkeleton';
import { Icon } from '../components/Icon';
import { OfferCard } from '../components/OfferCard';
import { PhotoImage } from '../components/PhotoImage';
import { SkeletonCards } from '../components/SkeletonCards';
import { offersOfSegment } from '../segments';
import { useShowcase } from '../ShowcaseContext';

// SEO landing page of one segment (title, intro, photo and its packages); the server already wrote the head and a prerendered body.
export function SegmentPage({ segment }: { readonly segment: SiteSegment }): ReactNode {
  const showcase = useShowcase();
  const siteName = useSiteName();
  useEffect(() => {
    document.title = segment.seoTitle === '' ? `${segment.title} — ${siteName}` : segment.seoTitle;
  }, [segment, siteName]);
  const offers = showcase.status === 'ready' ? offersOfSegment(showcase.offers.all, segment) : [];
  return (
    <main className="catalog segment-page" id="catalog">
      <Link className="detail-back" to="/"><Icon name="arrow-left" /><span>{t('segment.home')}</span></Link>
      <header className="segment-header">
        <h1>{segment.title}</h1>
        {segment.intro === '' ? null : <p className="segment-intro">{segment.intro}</p>}
      </header>
      <figure className="news-hero segment-photo"><PhotoImage src={segment.imageUrl ?? undefined} alt="" fallbackIcon="camera" loading="lazy" decoding="async" /></figure>
      <h2>{t('segment.offersHeading')}</h2>
      {showcase.status === 'loading' && <SkeletonCards count={Math.max(1, segment.packageIds.length)} label={t('segment.loading')} />}
      {showcase.status === 'error' && <p className="catalog-empty">{showcase.message}</p>}
      {showcase.status === 'ready' && (offers.length === 0
        ? <p className="catalog-empty">{t('segment.empty')}</p>
        : <div className="offer-grid">{offers.map((offer) => <OfferCard key={offer.id} offer={offer} variant="compact" />)}</div>)}
      <p><Link className="btn btn-ghost btn-small" to="/produtos"><Icon name="arrow-right" /><span>{t('segment.allOffers')}</span></Link></p>
    </main>
  );
}

export function SegmentLoading(): ReactNode {
  return <main className="catalog segment-page" id="catalog"><ArticleSkeleton label={t('segment.loading')} /></main>;
}
