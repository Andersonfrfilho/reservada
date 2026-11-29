// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { MarkdownContent } from '@adatechnology/content-ui';
import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { describeError } from '../api/ApiError';
import { publicApi } from '../api/publicApi';
import type { LegalPageData, LegalPageKind } from '../api/types';
import { useSiteName } from '../context/SiteContext';
import { t } from '../i18n/messages';
import { Icon } from '../showcase/components/Icon';

import '@adatechnology/content-ui/styles.css';
import '../styles/news.css';

type LegalPageState = { readonly status: 'loading' } | { readonly status: 'error'; readonly message: string } | { readonly status: 'ready'; readonly page: LegalPageData };

function setDescription(content: string): void {
  document.querySelector('meta[name="description"]')?.setAttribute('content', content);
}

// Privacy, terms and data deletion: public, no login. The text comes from the server (the owner's own, or the generic one filled with the company's data).
export function LegalPage({ kind }: { readonly kind: LegalPageKind }): ReactNode {
  const siteName = useSiteName();
  const [state, setState] = useState<LegalPageState>({ status: 'loading' });
  useEffect(() => {
    let isActive = true;
    setState({ status: 'loading' });
    publicApi.fetchLegalPage(kind)
      .then((page) => { if (isActive) setState({ status: 'ready', page }); })
      .catch((error: unknown) => { if (isActive) setState({ status: 'error', message: describeError(error) }); });
    return () => { isActive = false; };
  }, [kind]);
  useEffect(() => {
    if (state.status !== 'ready') return;
    document.title = `${state.page.title} — ${siteName}`;
    setDescription(state.page.description);
  }, [state, siteName]);
  return (
    <main className="catalog news-page news-post-page about-page" id="catalog">
      <Link className="detail-back" to="/"><Icon name="arrow-left" /><span>{t('legal.home')}</span></Link>
      {state.status === 'loading' && <p className="news-state" role="status">{t('legal.loading')}</p>}
      {state.status === 'error' && <p className="news-state" role="alert"><Icon name="x-circle" />{state.message}</p>}
      {state.status === 'ready' && (
        <article className="news-article">
          <header className="news-article-header">
            <h1>{state.page.title}</h1>
            <p className="news-lede">{t('legal.lastUpdate', { date: state.page.updatedLabel })}</p>
          </header>
          <MarkdownContent markdown={state.page.markdown} className="news-prose" />
        </article>
      )}
    </main>
  );
}
