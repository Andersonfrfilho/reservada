// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useRef, type ReactNode } from 'react';
import { PostPage } from '@adatechnology/content-ui';
import { Link, useParams } from 'react-router-dom';

import { useSiteName } from '../context/SiteContext';
import { ROUTER_BASENAME } from '../lib/constants';
import { Icon } from '../showcase/components/Icon';
import { applyPostMeta } from './applyPostMeta';
import { NewsProvider } from './NewsProvider';

// One post, with share buttons and the post's meta tags in the <head>.
export function NewsPostPage(): ReactNode {
  const { slug = '' } = useParams();
  const siteName = useSiteName();
  const clearMeta = useRef<() => void>(() => undefined);
  const postUrl = `${window.location.origin}${ROUTER_BASENAME}/novidades/${slug}`;
  useEffect(() => () => clearMeta.current(), []);
  return (
    <main className="catalog news-page" id="catalog">
      <Link className="detail-back" to="/novidades"><Icon name="arrow-left" /><span>Todas as novidades</span></Link>
      <NewsProvider>
        <PostPage
          key={slug}
          slug={slug}
          shareUrl={postUrl}
          getTagHref={(tag) => `/novidades?tag=${encodeURIComponent(tag)}`}
          onLoaded={(post) => {
            clearMeta.current();
            clearMeta.current = applyPostMeta({ post, url: postUrl, siteName });
          }}
        />
      </NewsProvider>
    </main>
  );
}
