// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { buildPostPath } from '@adatechnology/content-contracts';
import type { PublicOriginTab } from '@adatechnology/content-ui';

const FIRST_PAGE = 1;
const NEWS_BASE_PATH = '/novidades';
const ORIGIN_PARAM = 'origem';
const GUEST_ORIGIN_TAB = 'hospedes';

// The public address is /novidades/<shortId>-<slug>: the short id finds the post, the slug is only for reading.
export function getPostHref(post: { readonly shortId: string; readonly slug: string }): string {
  return buildPostPath({ basePath: NEWS_BASE_PATH, shortId: post.shortId, slug: post.slug });
}

export function getTagHref(tag: string): string {
  return `/novidades?tag=${encodeURIComponent(tag)}`;
}

export function getListHref(params: { readonly page: number; readonly tag?: string | undefined; readonly origin?: PublicOriginTab | undefined }): string {
  const query = new URLSearchParams();
  if (params.origin === GUEST_ORIGIN_TAB) query.set(ORIGIN_PARAM, GUEST_ORIGIN_TAB);
  if (params.page > FIRST_PAGE) query.set('page', String(params.page));
  if (params.tag) query.set('tag', params.tag);
  const text = query.toString();
  return text ? `/novidades?${text}` : '/novidades';
}
