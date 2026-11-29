// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ContentPublicApi } from '@adatechnology/content-ui';

import { t } from '../i18n/messages';

const PUBLIC_POSTS_URL = '/v1/content/public/posts';
const NOT_FOUND_STATUS = 404;

function toQuery(params: Record<string, string | number | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== '') query.set(key, String(value));
  const text = query.toString();
  return text ? `?${text}` : '';
}

async function fetchJson(url: string): Promise<Response> {
  const response = await fetch(url);
  if (response.ok || response.status === NOT_FOUND_STATUS) return response;
  throw new Error(t('news.loadError'));
}

// content-ui over the public routes of content-module (news of the default tenant; no login).
export const newsPublicApi: ContentPublicApi = {
  listPublishedPosts: async (params) => (await fetchJson(`${PUBLIC_POSTS_URL}${toQuery({ ...params })}`)).json(),
  getPublishedPost: async (slug) => {
    const response = await fetchJson(`${PUBLIC_POSTS_URL}/${encodeURIComponent(slug)}`);
    if (response.status === NOT_FOUND_STATUS) return undefined;
    return ((await response.json()) as { data: Awaited<ReturnType<ContentPublicApi['getPublishedPost']>> }).data;
  },
  listTags: async () => ((await (await fetchJson('/v1/content/public/tags')).json()) as { data: never[] }).data,
};
