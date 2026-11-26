// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
const FIRST_PAGE = 1;

export function getPostHref(slug: string): string {
  return `/novidades/${slug}`;
}

export function getTagHref(tag: string): string {
  return `/novidades?tag=${encodeURIComponent(tag)}`;
}

export function getListHref(params: { readonly page: number; readonly tag?: string | undefined }): string {
  const query = new URLSearchParams();
  if (params.page > FIRST_PAGE) query.set('page', String(params.page));
  if (params.tag) query.set('tag', params.tag);
  const text = query.toString();
  return text ? `/novidades?${text}` : '/novidades';
}
