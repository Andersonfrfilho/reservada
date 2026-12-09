// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useRef, type ReactNode } from 'react';
import { useAsyncResource, useContentPublicApi, useContentText } from '@adatechnology/content-ui';
import { buildPostRef } from '@adatechnology/content-contracts';
import { Link, Navigate, useParams } from 'react-router-dom';

import { useSiteName } from '../context/SiteContext';
import { t } from '../i18n/messages';
import { buildSitePath } from '../lib/constants';
import { Icon } from '../showcase/components/Icon';
import { applyPostMeta } from './applyPostMeta';
import { NewsProvider } from './NewsProvider';
import { PostArticle } from './PostArticle';
import { ArticleSkeleton } from '../showcase/components/ArticleSkeleton';

function PostLoader({ slug }: { readonly slug: string }): ReactNode {
  const api = useContentPublicApi();
  const { messages } = useContentText();
  const siteName = useSiteName();
  const resource = useAsyncResource(() => api.getPublishedPost(slug), slug);
  const post = resource.data;
  const canonicalPath = post ? buildSitePath(`/novidades/${encodeURIComponent(buildPostRef(post))}`) : undefined;
  const shareUrl = `${window.location.origin}${canonicalPath ?? ''}`;
  const clearMeta = useRef<() => void>(() => undefined);
  useEffect(() => {
    if (!post) return undefined;
    clearMeta.current = applyPostMeta({ post, url: shareUrl, siteName });
    return () => clearMeta.current();
  }, [post, shareUrl, siteName]);
  // A shared link with an old slug (or only the short id) lands on the canonical address.
  if (post && buildPostRef(post) !== slug.toLowerCase()) return <Navigate to={`/novidades/${encodeURIComponent(buildPostRef(post))}`} replace />;
  if (resource.isLoading && !post) return <ArticleSkeleton label={messages.loading} />;
  if (!post) return <p className="news-state"><Icon name="sparkles" />{messages.notFound}</p>;
  // Keyed by post: the typing effect rewraps the text, so each post gets a fresh article instead of a patched one.
  return <PostArticle key={post.id} post={post} shareUrl={shareUrl} />;
}

// One post: hero, reading column, tags, share block and related posts, with the meta tags in the <head>.
export function NewsPostPage(): ReactNode {
  const { slug = '' } = useParams();
  return (
    <main className="catalog news-page news-post-page" id="catalog">
      <Link className="detail-back" to="/novidades"><Icon name="arrow-left" /><span>{t('news.post.allNews')}</span></Link>
      <NewsProvider><PostLoader key={slug} slug={slug} /></NewsProvider>
    </main>
  );
}
