// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { ContentProvider, type ContentMessages, type RenderLinkProps } from '@adatechnology/content-ui';
import '@adatechnology/content-ui/styles.css';
import { Link } from 'react-router-dom';

import { CURRENT_LOCALE } from '../i18n/currentLocale';
import { t } from '../i18n/messages';
import '../styles/news.css';
import { newsPublicApi } from './newsApi';

function renderRouterLink({ href, children, ...props }: RenderLinkProps): ReactNode {
  if (!href.startsWith('/')) return <a href={href} {...props}>{children}</a>;
  return <Link to={href} {...props}>{children}</Link>;
}

// content-ui ships Portuguese and English; every other language comes from our own message files.
function buildContentMessages(): Partial<ContentMessages> {
  return {
    loading: t('news.content.loading'), loadError: t('news.content.loadError'), retry: t('news.content.retry'), readingTime: t('news.content.readingTime'),
    byAuthor: t('news.content.byAuthor'), tagsLabel: t('news.content.tagsLabel'), notFound: t('news.content.notFound'), postsEmpty: t('news.content.postsEmpty'),
  };
}

export function NewsProvider({ children }: { readonly children: ReactNode }): ReactNode {
  return (
    <ContentProvider publicApi={newsPublicApi} locale={CURRENT_LOCALE === 'pt-BR' ? 'pt-BR' : 'en'} messages={buildContentMessages()} renderLink={renderRouterLink}>
      {children}
    </ContentProvider>
  );
}
