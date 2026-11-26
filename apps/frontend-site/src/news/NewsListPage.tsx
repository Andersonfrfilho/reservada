// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, type ReactNode } from 'react';
import { PostListPage } from '@adatechnology/content-ui';
import { Link, useSearchParams } from 'react-router-dom';

import { useSiteName } from '../context/SiteContext';
import { Icon } from '../showcase/components/Icon';
import { NewsProvider } from './NewsProvider';

const FIRST_PAGE = 1;

function toListHref(params: { readonly page: number; readonly tag?: string | undefined }): string {
  const query = new URLSearchParams();
  if (params.page > FIRST_PAGE) query.set('page', String(params.page));
  if (params.tag) query.set('tag', params.tag);
  const text = query.toString();
  return text ? `/novidades?${text}` : '/novidades';
}

// News list of the site: public posts of the default tenant, paginated, filterable by tag.
export function NewsListPage(): ReactNode {
  const [searchParams] = useSearchParams();
  const page = Math.max(FIRST_PAGE, Number(searchParams.get('page')) || FIRST_PAGE);
  const tag = searchParams.get('tag') ?? undefined;
  const siteName = useSiteName();
  useEffect(() => {
    document.title = `Novidades — ${siteName}`;
  }, [siteName]);
  return (
    <main className="catalog news-page" id="catalog">
      <Link className="detail-back" to="/"><Icon name="arrow-left" /><span>Voltar ao início</span></Link>
      <NewsProvider>
        <PostListPage page={page} {...(tag ? { tag } : {})} title="Novidades" getPostHref={(slug) => `/novidades/${slug}`} getListHref={toListHref} />
      </NewsProvider>
    </main>
  );
}
