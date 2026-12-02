// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { formatTagLabel } from '@adatechnology/content-contracts';
import type { ReactNode } from 'react';
import { formatPostDate, MarkdownContent, useContentText } from '@adatechnology/content-ui';
import type { PublicPost } from '@adatechnology/content-contracts';
import { Link } from 'react-router-dom';

import { Icon } from '../showcase/components/Icon';
import { PhotoPlaceholder } from '../showcase/components/PhotoPlaceholder';
import { GuestByline } from './GuestByline';
import { GuestPostReport } from './GuestPostReport';
import { PostShare } from './PostShare';
import { RelatedPosts } from './RelatedPosts';
import { getListHref, getTagHref } from './newsLinks';

type PostArticleProps = { readonly post: PublicPost; readonly shareUrl: string };

export function PostArticle({ post, shareUrl }: PostArticleProps): ReactNode {
  const { locale, format } = useContentText();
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
            <li><Icon name="calendar" /><time dateTime={post.publishedAt}>{formatPostDate(post.publishedAt, locale)}</time></li>
            <li><Icon name="clock" />{format('readingTime', { minutes: post.readingTimeMinutes })}</li>
            {post.communityAuthor !== null && <li><GuestByline author={post.communityAuthor} /></li>}
            {post.authorName !== null && post.communityAuthor === null && <li><Icon name="user" />{format('byAuthor', { author: post.authorName })}</li>}
          </ul>
          {post.excerpt !== null && <p className="news-lede">{post.excerpt}</p>}
        </header>
        <MarkdownContent markdown={post.body} headingLevelOffset={1} className="news-prose" />
        {post.tags.length > 0 && (
          <nav className="news-tags-bar" aria-label="Assuntos desta novidade">
            <span className="news-tags-label">Assuntos</span>
            {post.tags.map((tag) => <Link key={tag} className="news-chip" to={getTagHref(tag)}>{formatTagLabel(tag, post.tagLabels)}</Link>)}
          </nav>
        )}
        <PostShare url={shareUrl} title={post.title} />
        {post.origin === 'community' && <GuestPostReport postId={post.id} />}
      </article>
      <RelatedPosts post={post} />
      <Link className="detail-back" to={getListHref({ page: 1, origin: post.origin === 'community' ? 'hospedes' : 'casa' })}><Icon name="arrow-left" /><span>Todas as novidades</span></Link>
    </>
  );
}
