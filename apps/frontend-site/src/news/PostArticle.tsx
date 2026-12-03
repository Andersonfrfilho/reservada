// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { formatTagLabel } from '@adatechnology/content-contracts';
import { useRef, type ReactNode } from 'react';
import { formatPostDate, MarkdownContent, PostShareBar, useContentText } from '@adatechnology/content-ui';
import type { PublicPost } from '@adatechnology/content-contracts';
import { Link } from 'react-router-dom';

import { CURRENT_LOCALE } from '../i18n/currentLocale';
import { t } from '../i18n/messages';
import { Icon } from '../showcase/components/Icon';
import { PhotoPlaceholder } from '../showcase/components/PhotoPlaceholder';
import { GuestByline } from './GuestByline';
import { GuestPostReport } from './GuestPostReport';
import { ReadingProgress } from './ReadingProgress';
import { RelatedPosts } from './RelatedPosts';
import { getListHref, getTagHref } from './newsLinks';
import { isStoryPost } from './storyPost';
import { useScrollReveal } from './useScrollReveal';

type PostArticleProps = { readonly post: PublicPost; readonly shareUrl: string };

export function PostArticle({ post, shareUrl }: PostArticleProps): ReactNode {
  const { format } = useContentText();
  const articleRef = useRef<HTMLElement>(null);
  const isStory = isStoryPost(post);
  const hasOverlay = isStory && post.coverImageUrl !== null;
  useScrollReveal(articleRef, post.id);
  return (
    <>
      <ReadingProgress articleRef={articleRef} />
      <article ref={articleRef} className={isStory ? 'news-article news-article--story' : 'news-article'}>
        <div className={hasOverlay ? 'news-masthead news-masthead--overlay' : 'news-masthead'}>
        <figure className="news-hero">
          {post.coverImageUrl === null
            ? <PhotoPlaceholder icon="sparkles" />
            : <img src={post.coverImageUrl} alt={post.coverImageAlt ?? ''} width={1680} height={720} decoding="async" />}
        </figure>
        <header className="news-article-header">
          <h1>{post.title}</h1>
          <ul className="news-meta">
            <li><Icon name="calendar" /><time dateTime={post.publishedAt}>{formatPostDate(post.publishedAt, CURRENT_LOCALE)}</time></li>
            <li><Icon name="clock" />{format('readingTime', { minutes: post.readingTimeMinutes })}</li>
            {post.communityAuthor !== null && <li><GuestByline author={post.communityAuthor} /></li>}
            {post.authorName !== null && post.communityAuthor === null && <li><Icon name="user" />{format('byAuthor', { author: post.authorName })}</li>}
          </ul>
          {post.excerpt !== null && <p className="news-lede">{post.excerpt}</p>}
        </header>
        </div>
        <div className="news-share news-share--top"><PostShareBar url={shareUrl} title={post.title} {...(post.excerpt === null ? {} : { text: post.excerpt })} /></div>
        <MarkdownContent markdown={post.body} headingLevelOffset={1} className="news-prose" />
        {post.tags.length > 0 && (
          <nav className="news-tags-bar" aria-label={t('news.post.tagsLabel')}>
            <span className="news-tags-label">{t('news.post.tags')}</span>
            {post.tags.map((tag) => <Link key={tag} className="news-chip" to={getTagHref(tag)}>{formatTagLabel(tag, post.tagLabels)}</Link>)}
          </nav>
        )}
        <section className="news-share" aria-labelledby="news-share-title">
          <h2 id="news-share-title">{t('news.share.title')}</h2>
          <PostShareBar url={shareUrl} title={post.title} {...(post.excerpt === null ? {} : { text: post.excerpt })} />
        </section>
        {post.origin === 'community' && <GuestPostReport postId={post.id} />}
      </article>
      <RelatedPosts post={post} />
      <Link className="detail-back" to={getListHref({ page: 1, origin: post.origin === 'community' ? 'hospedes' : 'casa' })}><Icon name="arrow-left" /><span>{t('news.post.allNews')}</span></Link>
    </>
  );
}
