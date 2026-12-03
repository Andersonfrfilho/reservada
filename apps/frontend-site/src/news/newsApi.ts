// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ContentPublicApi } from '@adatechnology/content-ui';

import { t } from '../i18n/messages';
import { requestOrThrow, toQuery, type Fetcher } from './contentHttp';

const PUBLIC_POSTS_URL = '/v1/content/public/posts';
const NOT_FOUND_STATUS = 404;

async function fetchJson(params: { readonly fetcher: Fetcher; readonly url: string }): Promise<Response> {
  try {
    return await requestOrThrow(params);
  } catch (error) {
    if ((error as { status?: number }).status === NOT_FOUND_STATUS) return new Response(null, { status: NOT_FOUND_STATUS });
    throw new Error(t('news.loadError'));
  }
}

// content-ui over the public routes of content-module (news of the default tenant; no login).
export function createNewsPublicApi(fetcher: Fetcher = (input, init) => fetch(input, init)): ContentPublicApi {
  return {
    isCommunityEnabled: true,
    listPublishedPosts: async (params) => (await fetchJson({ fetcher, url: `${PUBLIC_POSTS_URL}${toQuery({ ...params })}` })).json(),
    getPublishedPost: async (slug) => {
      const response = await fetchJson({ fetcher, url: `${PUBLIC_POSTS_URL}/${encodeURIComponent(slug)}` });
      if (response.status === NOT_FOUND_STATUS) return undefined;
      return ((await response.json()) as { data: Awaited<ReturnType<ContentPublicApi['getPublishedPost']>> }).data;
    },
    listTags: async () => ((await (await fetchJson({ fetcher, url: '/v1/content/public/tags' })).json()) as { data: never[] }).data,
    // Errors keep `status`/`code`/`publicDetails` so content-ui maps 429 to "too many reports" and 404 to "unavailable".
    reportPost: async ({ postId, reason }) => {
      await requestOrThrow({
        fetcher, url: `${PUBLIC_POSTS_URL}/${encodeURIComponent(postId)}/reports`,
        init: { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason }) },
      });
    },
  };
}

export const newsPublicApi = createNewsPublicApi();
