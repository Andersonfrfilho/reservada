// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';
import { useAsyncResource, useContentPublicApi } from '@adatechnology/content-ui';
import type { PublicPost, PublicPostSummary } from '@adatechnology/content-contracts';

import { t } from '../i18n/messages';
import { NewsCard } from './NewsCard';

const CANDIDATE_COUNT = 24;
const RELATED_COUNT = 3;

function sharedTagCount(candidate: PublicPostSummary, post: PublicPost): number {
  return candidate.tags.filter((tag) => post.tags.includes(tag)).length;
}

// Posts sharing the most tags first; the latest ones fill what is left (the list already comes newest first).
export function pickRelatedPosts(post: PublicPost, candidates: readonly PublicPostSummary[]): readonly PublicPostSummary[] {
  const others = candidates.filter((candidate) => candidate.id !== post.id);
  const ranked = others.map((candidate, index) => ({ candidate, index, shared: sharedTagCount(candidate, post) }));
  ranked.sort((left, right) => right.shared - left.shared || left.index - right.index);
  return ranked.slice(0, RELATED_COUNT).map((entry) => entry.candidate);
}

export function RelatedPosts({ post }: { readonly post: PublicPost }): ReactNode {
  const api = useContentPublicApi();
  const resource = useAsyncResource(() => api.listPublishedPosts({ page: 1, pageSize: CANDIDATE_COUNT }), 'related-candidates');
  const related = pickRelatedPosts(post, resource.data?.data ?? []);
  if (related.length === 0) return null;
  return (
    <section className="news-related" aria-labelledby="news-related-title">
      <h2 id="news-related-title">{t('news.related.title')}</h2>
      <div className="offer-grid news-grid">{related.map((entry) => <NewsCard key={entry.id} post={entry} />)}</div>
    </section>
  );
}
