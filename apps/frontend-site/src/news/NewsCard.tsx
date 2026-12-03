// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { formatTagLabel } from '@adatechnology/content-contracts';
import type { ReactNode } from 'react';
import { formatPostDate, useContentText } from '@adatechnology/content-ui';
import type { PublicPostSummary } from '@adatechnology/content-contracts';
import { Link } from 'react-router-dom';

import { CURRENT_LOCALE } from '../i18n/currentLocale';
import { t } from '../i18n/messages';
import { Icon } from '../showcase/components/Icon';
import { PhotoPlaceholder } from '../showcase/components/PhotoPlaceholder';
import { GuestByline } from './GuestByline';
import { getPostHref } from './newsLinks';

// Same card shell as the landing offers: cover on top, eyebrow, title, summary, chips, one action.
export function NewsCard({ post }: { readonly post: PublicPostSummary }): ReactNode {
  const { format } = useContentText();
  const href = getPostHref(post);
  return (
    <article className="offer-card news-card">
      <Link className="news-card-media" to={href} tabIndex={-1} aria-label={post.title}>
        {post.coverImageUrl === null
          ? <PhotoPlaceholder icon="sparkles" />
          : <img src={post.coverImageUrl} alt={post.coverImageAlt ?? ''} loading="lazy" decoding="async" />}
      </Link>
      <div className="offer-body">
        <span className="offer-eyebrow">
          <time dateTime={post.publishedAt}>{formatPostDate(post.publishedAt, CURRENT_LOCALE)}</time> · {format('readingTime', { minutes: post.readingTimeMinutes })}
        </span>
        {post.communityAuthor !== null && <p className="news-card-byline"><GuestByline author={post.communityAuthor} /></p>}
        <h3><Link to={href}>{post.title}</Link></h3>
        {post.excerpt !== null && <p className="offer-summary">{post.excerpt}</p>}
        {post.tags.length > 0 && <ul className="pill-list">{post.tags.map((tag) => <li key={tag}>{formatTagLabel(tag, post.tagLabels)}</li>)}</ul>}
        <div className="offer-foot">
          <Link className="btn btn-ghost btn-small" to={href}><span>{t('news.card.read')}</span><Icon name="arrow-right" /></Link>
        </div>
      </div>
    </article>
  );
}
