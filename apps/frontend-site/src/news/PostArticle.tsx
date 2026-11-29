// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { formatTagLabel } from '@adatechnology/content-contracts';
import type { ReactNode } from 'react';
import { formatPostDate, MarkdownContent, useContentText } from '@adatechnology/content-ui';
import type { PublicPost } from '@adatechnology/content-contracts';
import { Link } from 'react-router-dom';

import { CURRENT_LOCALE } from '../i18n/currentLocale';
import { t } from '../i18n/messages';
import { Icon } from '../showcase/components/Icon';
import { PhotoPlaceholder } from '../showcase/components/PhotoPlaceholder';
import { PostShare } from './PostShare';
import { RelatedPosts } from './RelatedPosts';
import { getTagHref } from './newsLinks';

type PostArticleProps = { readonly post: PublicPost; readonly shareUrl: string };

export function PostArticle({ post, shareUrl }: PostArticleProps): ReactNode {
  const { format } = useContentText();
  return (
    <>
      <article className="news-article">
        <figure className="news-hero">
          {post.coverImageUrl === null
            ? <PhotoPlaceholder icon="sparkles" />
            : <img src={post.coverImageUrl} alt={post.coverImageAlt ?? ''} decoding="async" />}
        </figure>
        <header className="news-article-header">
          <h1>{post.title}</h1>
          <ul className="news-meta">
            <li><Icon name="calendar" /><time dateTime={post.publishedAt}>{formatPostDate(post.publishedAt, CURRENT_LOCALE)}</time></li>
            <li><Icon name="clock" />{format('readingTime', { minutes: post.readingTimeMinutes })}</li>
            {post.authorName !== null && <li><Icon name="user" />{format('byAuthor', { author: post.authorName })}</li>}
          </ul>
          {post.excerpt !== null && <p className="news-lede">{post.excerpt}</p>}
        </header>
        <MarkdownContent markdown={post.body} headingLevelOffset={1} className="news-prose" />
        {post.tags.length > 0 && (
          <nav className="news-tags-bar" aria-label={t('news.post.tagsLabel')}>
            <span className="news-tags-label">{t('news.post.tags')}</span>
            {post.tags.map((tag) => <Link key={tag} className="news-chip" to={getTagHref(tag)}>{formatTagLabel(tag, post.tagLabels)}</Link>)}
          </nav>
        )}
        <PostShare url={shareUrl} title={post.title} />
      </article>
      <RelatedPosts post={post} />
      <Link className="detail-back" to="/novidades"><Icon name="arrow-left" /><span>{t('news.post.allNews')}</span></Link>
    </>
  );
}
