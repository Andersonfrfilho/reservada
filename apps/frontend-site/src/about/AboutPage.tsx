// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { MarkdownContent } from '@adatechnology/content-ui';
import { useEffect, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { t } from '../i18n/messages';
import { useSite, useSiteName, useSitePhotos, useSitePresentation } from '../context/SiteContext';
import { ValuesSection } from '../showcase/pages/landing/LandingExtras';
import { Icon } from '../showcase/components/Icon';

import '@adatechnology/content-ui/styles.css';
import '../styles/news.css';
import { ArticleSkeleton } from '../showcase/components/ArticleSkeleton';

// "Nossa história" (spec 006): the company's own story, in markdown, edited in Painel > Site. Off → a short "not found".
export function AboutPage(): ReactNode {
  const state = useSite();
  const { about } = useSitePresentation();
  const siteName = useSiteName();
  const heroPhoto = useSitePhotos().hero[0];
  useEffect(() => {
    if (about.isEnabled) document.title = `${about.title} — ${siteName}`;
  }, [about, siteName]);
  if (state.status !== 'ready') return <main className="catalog news-page news-post-page" id="catalog"><ArticleSkeleton label={t('about.loading')} /></main>;
  return (
    <>
    <main className="catalog news-page news-post-page about-page" id="catalog">
      <Link className="detail-back" to="/"><Icon name="arrow-left" /><span>{t('about.home')}</span></Link>
      {about.isEnabled ? (
        <article className="news-article">
          {heroPhoto === undefined ? null : <figure className="news-hero"><img src={heroPhoto} alt="" /></figure>}
          <header className="news-article-header">
            <h1>{about.title}</h1>
            {about.summary === '' ? null : <p className="news-lede">{about.summary}</p>}
          </header>
          <MarkdownContent markdown={about.body} headingLevelOffset={1} className="news-prose" />
        </article>
      ) : (
        <p className="news-state"><Icon name="sparkles" />{t('about.notPublished')}</p>
      )}
    </main>
    {about.isEnabled && <ValuesSection />}
    </>
  );
}
