// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import type { Fetcher } from './contentHttp';
import { createNewsPublicApi } from './newsApi';

const json = (status: number, body: unknown, headers: Record<string, string> = {}): Response => new Response(JSON.stringify(body), { status, headers });

describe('createNewsPublicApi', () => {
  test('enables the community tabs and forwards origin to the list', async () => {
    const urls: string[] = [];
    const fetcher: Fetcher = async (url) => { urls.push(url); return json(200, { data: [], pagination: {} }); };
    const api = createNewsPublicApi(fetcher);
    expect(api.isCommunityEnabled).toBe(true);
    await api.listPublishedPosts({ page: 1, pageSize: 9, origin: 'community' });
    expect(urls[0]).toBe('/v1/content/public/posts?page=1&pageSize=9&origin=community');
  });

  test('reports a post with POST /v1/content/public/posts/:id/reports and the reason only', async () => {
    const calls: { url: string; init: RequestInit | undefined }[] = [];
    const fetcher: Fetcher = async (url, init) => { calls.push({ url, init }); return json(202, { data: { id: 'r1' } }); };
    await createNewsPublicApi(fetcher).reportPost?.({ postId: 'abc', reason: 'Conteúdo impróprio' });
    expect(calls[0]?.url).toBe('/v1/content/public/posts/abc/reports');
    expect(calls[0]?.init?.method).toBe('POST');
    expect(calls[0]?.init?.body).toBe(JSON.stringify({ reason: 'Conteúdo impróprio' }));
  });

  test('report errors keep status and code for content-ui (429 and 404)', async () => {
    const tooMany = createNewsPublicApi(async () => json(429, { error: { code: 'RATE_LIMITED', message: 'm' } }, { 'Retry-After': '60' }));
    expect(await tooMany.reportPost?.({ postId: 'a', reason: 'abc' }).catch((reason: unknown) => reason)).toMatchObject({ status: 429, statusCode: 429 });
    const missing = createNewsPublicApi(async () => json(404, { error: { code: 'CONTENT_POST_NOT_FOUND', message: 'm' } }));
    expect(await missing.reportPost?.({ postId: 'a', reason: 'abc' }).catch((reason: unknown) => reason)).toMatchObject({ status: 404, code: 'CONTENT_POST_NOT_FOUND' });
  });

  test('a missing post resolves undefined; other failures reject', async () => {
    expect(await createNewsPublicApi(async () => json(404, {})).getPublishedPost('x')).toBeUndefined();
    await expect(createNewsPublicApi(async () => json(500, {})).getPublishedPost('x')).rejects.toThrow();
  });
});
