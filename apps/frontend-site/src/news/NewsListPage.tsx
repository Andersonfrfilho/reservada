// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { formatTagLabel } from '@adatechnology/content-contracts';
import { useEffect, type ReactNode } from 'react';
import { parsePublicOriginTab, PublicOriginTabs, useAsyncResource, useContentPublicApi, useContentText, type PublicOriginTab } from '@adatechnology/content-ui';
import { Link, useSearchParams } from 'react-router-dom';

import { useSiteName } from '../context/SiteContext';
import { t } from '../i18n/messages';
import { Icon } from '../showcase/components/Icon';
import { NewsCard } from './NewsCard';
import { NewsPagination } from './NewsPagination';
import { NewsProvider } from './NewsProvider';
import { useNewsLabel } from './useNewsLabel';
import { getListHref } from './newsLinks';

const FIRST_PAGE = 1;
const PAGE_SIZE = 9;

type NewsListProps = { readonly page: number; readonly tag: string | undefined; readonly origin: PublicOriginTab };

function NewsList({ page, tag, origin }: NewsListProps): ReactNode {
  const api = useContentPublicApi();
  const { messages } = useContentText();
  const posts = useAsyncResource(() => api.listPublishedPosts({ page, pageSize: PAGE_SIZE, origin: origin === 'hospedes' ? 'community' : 'staff', ...(tag ? { tag } : {}) }), JSON.stringify({ page, tag, origin }));
  const tags = useAsyncResource(() => (api.listTags ? api.listTags() : Promise.resolve([])), 'public-tags');
  const items = posts.data?.data ?? [];
  return (
    <>
      {api.isCommunityEnabled && <PublicOriginTabs active={origin} getTabHref={(target) => getListHref({ page: FIRST_PAGE, origin: target })} />}
      {(tags.data?.length ?? 0) > 0 && (
        <nav className="news-tags-bar" aria-label={messages.tagsLabel}>
          <span className="news-tags-label">{t('news.list.subject')}</span>
          <Link className="filter-pill" to={getListHref({ page: FIRST_PAGE, origin })} {...(tag === undefined ? { 'aria-current': "page" as const } : {})}>{t('news.list.all')}</Link>
          {tags.data?.map((entry) => (
            <Link key={entry.tag} className="filter-pill" to={getListHref({ page: FIRST_PAGE, tag: entry.tag, origin })} {...(entry.tag === tag ? { 'aria-current': "page" as const } : {})}>
              {formatTagLabel(entry.tag)}<span className="filter-count">{entry.count}</span>
            </Link>
          ))}
        </nav>
      )}
      {posts.isLoading && !posts.data && <div className="offer-grid news-grid" role="status" aria-busy="true"><span className="sr-only">{messages.loading}</span>{[0, 1, 2].map((index) => <i key={index} className="skeleton skeleton-news-card" aria-hidden="true" />)}</div>}
      {posts.error !== undefined && !posts.data && (
        <div className="news-state" role="alert"><p>{messages.loadError}</p><button type="button" className="btn btn-primary" onClick={posts.reload}>{messages.retry}</button></div>
      )}
      {posts.data && items.length === 0 && <p className="news-state"><Icon name="sparkles" />{messages.postsEmpty}</p>}
      {items.length > 0 && <div className="offer-grid news-grid">{items.map((post) => <NewsCard key={post.id} post={post} />)}</div>}
      {posts.data && <NewsPagination page={page} totalPages={posts.data.pagination.totalPages} getPageHref={(target) => getListHref({ page: target, tag, origin })} />}
    </>
  );
}

// News list of the site: public posts of the default tenant, paginated, filterable by tag.
export function NewsListPage(): ReactNode {
  const [searchParams] = useSearchParams();
  const page = Math.max(FIRST_PAGE, Number(searchParams.get('page')) || FIRST_PAGE);
  const tag = searchParams.get('tag') ?? undefined;
  const origin = parsePublicOriginTab(searchParams.toString());
  const siteName = useSiteName();
  const newsLabel = useNewsLabel();
  useEffect(() => {
    document.title = t('news.list.documentTitle', { title: newsLabel, siteName });
  }, [newsLabel, siteName]);
  return (
    <main className="catalog news-page" id="catalog">
      <Link className="detail-back" to="/"><Icon name="arrow-left" /><span>{t('news.list.backHome')}</span></Link>
      <h1>{newsLabel}</h1>
      <p className="news-lead">{t('news.list.lead')}</p>
      <NewsProvider><NewsList page={page} tag={tag} origin={origin} /></NewsProvider>
    </main>
  );
}
