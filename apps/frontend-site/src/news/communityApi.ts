// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { CommunityPost, ContentSettings, Paginated } from '@adatechnology/content-contracts';
import type { CommunityContentProvider } from '@adatechnology/content-ui';

import { requestOrThrow, toQuery, type Fetcher } from './contentHttp';

// The guest cookie is scoped to /v1/public, so the community routes are mounted under it.
const COMMUNITY_URL = '/v1/public/content/community';
const NOT_ELIGIBLE_STATUS = 403;

// Same rule as the API's toDefaultDisplayName (communityAuthor.adapter.ts); the two cannot share a package, so both are tested with the same cases.
export function toDefaultDisplayName(fullName: string): string {
  const [firstName = '', ...otherNames] = fullName.trim().split(/\s+/);
  const lastName = otherNames.at(-1);
  return lastName ? `${firstName} ${lastName.charAt(0).toUpperCase()}.` : firstName;
}

function jsonInit(params: { readonly method: string; readonly body?: unknown }): RequestInit {
  const base: RequestInit = { method: params.method, credentials: 'include' };
  if (params.body === undefined) return base;
  return { ...base, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(params.body) };
}

// content-ui "Minhas histórias" over /v1/public/content/community/* with the guest-area cookie.
export function createCommunityProvider(params: { readonly fullName: string; readonly fetcher?: Fetcher }): CommunityContentProvider {
  const fetcher: Fetcher = params.fetcher ?? ((input, init) => fetch(input, init));
  const call = (url: string, init: RequestInit): Promise<Response> => requestOrThrow({ fetcher, url, init });
  const readData = async <TData>(response: Response): Promise<TData> => ((await response.json()) as { data: TData }).data;
  return {
    defaultDisplayName: toDefaultDisplayName(params.fullName),
    listOwnPosts: async (query) => (await call(`${COMMUNITY_URL}/posts${toQuery({ ...query })}`, jsonInit({ method: 'GET' }))).json() as Promise<Paginated<CommunityPost>>,
    getOwnPost: async (id) => readData(await call(`${COMMUNITY_URL}/posts/${id}`, jsonInit({ method: 'GET' }))),
    createPost: async (input) => readData(await call(`${COMMUNITY_URL}/posts`, jsonInit({ method: 'POST', body: input }))),
    updatePost: async (id, input) => readData(await call(`${COMMUNITY_URL}/posts/${id}`, jsonInit({ method: 'PATCH', body: input }))),
    submitPost: async ({ id, termsAccepted }) => readData(await call(`${COMMUNITY_URL}/posts/${id}/submit`, jsonInit({ method: 'POST', body: { termsAccepted } }))),
    deletePost: async (id) => { await call(`${COMMUNITY_URL}/posts/${id}`, jsonInit({ method: 'DELETE' })); },
    // The company's moderation mode lets the editor's public notice say when the story appears.
    getLimits: async () => {
      const settings = await readData<ContentSettings>(await call(`${COMMUNITY_URL}/settings`, jsonInit({ method: 'GET' })));
      return { maxImagesPerPost: settings.maxImagesPerPost, dailyLimit: settings.communityDailyLimit, moderation: settings.communityModeration };
    },
    uploadImage: async (file) => readData(await call(`${COMMUNITY_URL}/images`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': file.type }, body: file })),
  };
}

// Eligible guests list their own posts (200); a 403 means no finished stay yet, so the tab stays hidden.
export async function checkCommunityEligibility(fetcher: Fetcher = (input, init) => fetch(input, init)): Promise<boolean> {
  const response = await fetcher(`${COMMUNITY_URL}/posts?pageSize=1`, { credentials: 'include' });
  if (response.status === NOT_ELIGIBLE_STATUS) return false;
  return response.ok;
}
