// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useRef, type ReactNode } from 'react';
import { useAsyncResource, useContentPublicApi, useContentText } from '@adatechnology/content-ui';
import { Link, useParams } from 'react-router-dom';

import { useSiteName } from '../context/SiteContext';
import { buildSitePath } from '../lib/constants';
import { Icon } from '../showcase/components/Icon';
import { applyPostMeta } from './applyPostMeta';
import { NewsProvider } from './NewsProvider';
import { PostArticle } from './PostArticle';

function PostLoader({ slug, shareUrl }: { readonly slug: string; readonly shareUrl: string }): ReactNode {
  const api = useContentPublicApi();
  const { messages } = useContentText();
  const siteName = useSiteName();
  const resource = useAsyncResource(() => api.getPublishedPost(slug), slug);
  const post = resource.data;
  const clearMeta = useRef<() => void>(() => undefined);
  useEffect(() => {
    if (!post) return undefined;
    clearMeta.current = applyPostMeta({ post, url: shareUrl, siteName });
    return () => clearMeta.current();
  }, [post, shareUrl, siteName]);
  if (resource.isLoading && !post) return <p className="news-state" role="status">{messages.loading}</p>;
  if (!post) return <p className="news-state"><Icon name="sparkles" />{messages.notFound}</p>;
  return <PostArticle post={post} shareUrl={shareUrl} />;
}

// One post: hero, reading column, tags, share block and related posts, with the meta tags in the <head>.
export function NewsPostPage(): ReactNode {
  const { slug = '' } = useParams();
  const shareUrl = `${window.location.origin}${buildSitePath(`/novidades/${slug}`)}`;
  return (
    <main className="catalog news-page news-post-page" id="catalog">
      <Link className="detail-back" to="/novidades"><Icon name="arrow-left" /><span>Todas as novidades</span></Link>
      <NewsProvider><PostLoader key={slug} slug={slug} shareUrl={shareUrl} /></NewsProvider>
    </main>
  );
}
