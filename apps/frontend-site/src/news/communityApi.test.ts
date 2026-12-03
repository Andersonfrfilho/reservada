// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { checkCommunityEligibility, createCommunityProvider, toDefaultDisplayName } from './communityApi';
import { ContentHttpError, type Fetcher } from './contentHttp';

type Call = { readonly url: string; readonly init: RequestInit | undefined };

function recordingFetcher(respond: () => Response): { readonly fetcher: Fetcher; readonly calls: Call[] } {
  const calls: Call[] = [];
  return { calls, fetcher: async (url, init) => { calls.push({ url, init }); return respond(); } };
}

const json = (status: number, body: unknown, headers: Record<string, string> = {}): Response => new Response(JSON.stringify(body), { status, headers });

describe('createCommunityProvider', () => {
  test('lists own posts under the guest cookie path, with credentials', async () => {
    const { fetcher, calls } = recordingFetcher(() => json(200, { data: [], pagination: { total: 0, page: 1, pageSize: 10, totalPages: 0 } }));
    const provider = createCommunityProvider({ fullName: 'Maria da Silva', fetcher });
    const page = await provider.listOwnPosts({ page: 2, pageSize: 5 });
    expect(page.data).toEqual([]);
    expect(calls[0]?.url).toBe('/v1/public/content/community/posts?page=2&pageSize=5');
    expect(calls[0]?.init?.credentials).toBe('include');
    expect(calls[0]?.init?.method).toBe('GET');
  });

  test('creates, updates and submits with the right verb, url and body', async () => {
    const { fetcher, calls } = recordingFetcher(() => json(200, { data: { id: 'p1' } }));
    const provider = createCommunityProvider({ fullName: 'Maria', fetcher });
    await provider.createPost({ title: 'T', body: 'B' } as never);
    await provider.updatePost('p1', { title: 'N' } as never);
    await provider.submitPost({ id: 'p1', termsAccepted: true });
    expect(calls.map((call) => `${call.init?.method} ${call.url}`)).toEqual([
      'POST /v1/public/content/community/posts', 'PATCH /v1/public/content/community/posts/p1', 'POST /v1/public/content/community/posts/p1/submit',
    ]);
    expect(calls[2]?.init?.body).toBe(JSON.stringify({ termsAccepted: true }));
    expect(calls.every((call) => call.init?.credentials === 'include')).toBe(true);
  });

  test('deletes with 204 and uploads the raw file with its content type', async () => {
    const { fetcher, calls } = recordingFetcher(() => new Response(null, { status: 204 }));
    const provider = createCommunityProvider({ fullName: 'Maria', fetcher });
    await provider.deletePost('p1');
    expect(calls[0]?.init?.method).toBe('DELETE');
    const upload = recordingFetcher(() => json(201, { data: { url: 'https://x/y.webp', key: 'k' } }));
    const file = new File(['x'], 'a.webp', { type: 'image/webp' });
    const uploaded = await createCommunityProvider({ fullName: 'Maria', fetcher: upload.fetcher }).uploadImage(file);
    expect(uploaded.url).toBe('https://x/y.webp');
    expect(upload.calls[0]?.url).toBe('/v1/public/content/community/images');
    expect((upload.calls[0]?.init?.headers as Record<string, string>)['Content-Type']).toBe('image/webp');
  });

  test('reads the company moderation mode and the limits from the guest settings route', async () => {
    const { fetcher, calls } = recordingFetcher(() => json(200, { data: { communityModeration: 'before', communityDailyLimit: 3, maxImagesPerPost: 12 } }));
    const limits = await createCommunityProvider({ fullName: 'Maria', fetcher }).getLimits?.();
    expect(limits).toEqual({ maxImagesPerPost: 12, dailyLimit: 3, moderation: 'before' });
    expect(calls[0]?.url).toBe('/v1/public/content/community/settings');
    expect(calls[0]?.init?.credentials).toBe('include');
  });

  test('keeps status, code and publicDetails on thrown errors, and reads Retry-After on 429', async () => {
    const forbidden = recordingFetcher(() => json(403, { error: { code: 'CONTENT_COMMUNITY_AUTHOR_NOT_ELIGIBLE', message: 'Ainda não.' } }));
    const error = await createCommunityProvider({ fullName: 'Maria', fetcher: forbidden.fetcher }).getOwnPost('p1').catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(ContentHttpError);
    expect(error).toMatchObject({ status: 403, statusCode: 403, code: 'CONTENT_COMMUNITY_AUTHOR_NOT_ELIGIBLE', message: 'Ainda não.' });

    const limited = recordingFetcher(() => json(429, { error: { code: 'RATE_LIMITED', message: 'Muitas.' } }, { 'Retry-After': '7200' }));
    const limitedError = await createCommunityProvider({ fullName: 'Maria', fetcher: limited.fetcher }).createPost({} as never).catch((reason: unknown) => reason);
    expect(limitedError).toMatchObject({ status: 429, publicDetails: { retryAfterSeconds: 7200 } });

    const tooMany = recordingFetcher(() => json(422, { error: { code: 'CONTENT_COMMUNITY_TOO_MANY_IMAGES', message: 'x', details: { max: 12 } } }));
    const tooManyError = await createCommunityProvider({ fullName: 'Maria', fetcher: tooMany.fetcher }).createPost({} as never).catch((reason: unknown) => reason);
    expect(tooManyError).toMatchObject({ code: 'CONTENT_COMMUNITY_TOO_MANY_IMAGES', publicDetails: { max: 12 } });
  });

  test('network failure becomes an error with status 0', async () => {
    const provider = createCommunityProvider({ fullName: 'Maria', fetcher: async () => { throw new TypeError('fail'); } });
    expect(await provider.getOwnPost('p1').catch((reason: unknown) => reason)).toMatchObject({ status: 0 });
  });

  test('suggests first name plus last initial', () => {
    expect(toDefaultDisplayName('Maria da Silva')).toBe('Maria S.');
    expect(createCommunityProvider({ fullName: 'João Pedro Souza', fetcher: async () => json(200, {}) }).defaultDisplayName).toBe('João S.');
    expect(toDefaultDisplayName('Cher')).toBe('Cher');
    expect(toDefaultDisplayName('Maria de Souza')).toBe('Maria S.');
    expect(toDefaultDisplayName('  Maria ')).toBe('Maria');
    expect(toDefaultDisplayName('ana   lima')).toBe('ana L.');
  });
});

describe('checkCommunityEligibility', () => {
  test('200 is eligible, 403 and 401 are not', async () => {
    expect(await checkCommunityEligibility(async () => json(200, { data: [] }))).toBe(true);
    expect(await checkCommunityEligibility(async () => json(403, {}))).toBe(false);
    expect(await checkCommunityEligibility(async () => json(401, {}))).toBe(false);
  });

  test('the expected 403 of an ineligible guest is not reported as an app error', async () => {
    const originalError = console.error;
    const reported: unknown[][] = [];
    console.error = (...args: unknown[]) => { reported.push(args); };
    try {
      await checkCommunityEligibility(async () => json(403, {}));
    } finally {
      console.error = originalError;
    }
    expect(reported).toEqual([]);
  });
});
