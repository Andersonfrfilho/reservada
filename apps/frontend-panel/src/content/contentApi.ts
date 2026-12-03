// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ContentAdminApi } from '@adatechnology/content-ui';

import { authorizedFetch } from '@/api/http';

const POSTS_URL = '/v1/content/posts';
const RECURRENCES_URL = '/v1/content/recurrences';
const SETTINGS_URL = '/v1/content/settings';
const REPORTS_URL = '/v1/content/reports';

// Moderation changes the pending count shown in the menu; the badge listens for this event.
export const NEWS_MODERATION_CHANGED_BROWSER_EVENT = 'reservada:news-moderation-changed';

async function announceModeration<TResult>(result: Promise<TResult>): Promise<TResult> {
  const value = await result;
  window.dispatchEvent(new Event(NEWS_MODERATION_CHANGED_BROWSER_EVENT));
  return value;
}

type ErrorBody = { readonly error?: { readonly message?: string } };

async function send(params: { readonly url: string; readonly init?: RequestInit }): Promise<Response> {
  const response = await authorizedFetch(params.url, params.init);
  if (response.ok) return response;
  const body = (await response.json().catch(() => undefined)) as ErrorBody | undefined;
  throw new Error(body?.error?.message ?? 'Algo deu errado. Tente de novo.');
}

async function readData<TData>(response: Response): Promise<TData> {
  return ((await response.json()) as { data: TData }).data;
}

function jsonInit(params: { readonly method: string; readonly body?: unknown }): RequestInit {
  if (params.body === undefined) return { method: params.method };
  return { method: params.method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(params.body) };
}

function toQuery(params: Record<string, string | number | boolean | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== '') query.set(key, String(value));
  const text = query.toString();
  return text ? `?${text}` : '';
}

// content-ui over the content-module admin routes (/v1/content/posts*), with the panel's bearer and session renewal.
export const contentAdminApi: ContentAdminApi = {
  listPosts: async (params) => (await send({ url: `${POSTS_URL}${toQuery({ ...params })}` })).json(),
  getPost: async (id) => readData(await send({ url: `${POSTS_URL}/${id}` })),
  createPost: async (input) => readData(await send({ url: POSTS_URL, init: jsonInit({ method: 'POST', body: input }) })),
  updatePost: async (id, input) => readData(await send({ url: `${POSTS_URL}/${id}`, init: jsonInit({ method: 'PATCH', body: input }) })),
  publishPost: async (id, input) => readData(await send({ url: `${POSTS_URL}/${id}/publish`, init: jsonInit({ method: 'POST', body: input ?? {} }) })),
  unpublishPost: async (id) => readData(await send({ url: `${POSTS_URL}/${id}/unpublish`, init: jsonInit({ method: 'POST' }) })),
  archivePost: (id) => announceModeration((async () => { await send({ url: `${POSTS_URL}/${id}`, init: jsonInit({ method: 'DELETE' }) }); })()),
  listTags: async () => readData(await send({ url: `${POSTS_URL}/tags` })),
  countPosts: async (params) => readData(await send({ url: `${POSTS_URL}/counts${toQuery({ origin: params?.origin })}` })),
  saveAsTemplate: async (id, input) => readData(await send({ url: `${POSTS_URL}/${id}/save-as-template`, init: jsonInit({ method: 'POST', body: input ?? {} }) })),
  createFromTemplate: async (id, input) => readData(await send({ url: `${POSTS_URL}/${id}/from-template`, init: jsonInit({ method: 'POST', body: input ?? {} }) })),
  republishPost: async (id, input) => readData(await send({ url: `${POSTS_URL}/${id}/republish`, init: jsonInit({ method: 'POST', body: input ?? {} }) })),
  listRecurrences: async () => readData(await send({ url: RECURRENCES_URL })),
  createRecurrence: async (input) => readData(await send({ url: RECURRENCES_URL, init: jsonInit({ method: 'POST', body: input }) })),
  updateRecurrence: async (id, input) => readData(await send({ url: `${RECURRENCES_URL}/${id}`, init: jsonInit({ method: 'PATCH', body: input }) })),
  removeRecurrence: async (id) => { await send({ url: `${RECURRENCES_URL}/${id}`, init: jsonInit({ method: 'DELETE' }) }); },
  uploadImage: async (file) => readData(await send({
    url: `${POSTS_URL}/images`, init: { method: 'POST', headers: { 'Content-Type': file.type }, body: file },
  })),
  uploadCoverImage: async (file) => readData(await send({
    url: `${POSTS_URL}/cover-images`, init: { method: 'POST', headers: { 'Content-Type': file.type }, body: file },
  })),
  approvePost: (id, expectedUpdatedAt) => announceModeration((async () => readData(await send({
    url: `${POSTS_URL}/${id}/approve`, init: jsonInit({ method: 'POST', ...(expectedUpdatedAt === undefined ? {} : { body: { expectedUpdatedAt } }) }),
  })))()),
  rejectPost: ({ id, note, expectedUpdatedAt }) => announceModeration((async () => readData(await send({
    url: `${POSTS_URL}/${id}/reject`, init: jsonInit({ method: 'POST', body: { note, ...(expectedUpdatedAt === undefined ? {} : { expectedUpdatedAt }) } }),
  })))()),
  unpublishCommunityPost: ({ id, note }) => announceModeration((async () => readData(await send({
    url: `${POSTS_URL}/${id}/unpublish-community`, init: jsonInit({ method: 'POST', ...(note === undefined ? {} : { body: { note } }) }),
  })))()),
  moderatePosts: (input) => announceModeration((async () => readData(await send({ url: `${POSTS_URL}/moderation`, init: jsonInit({ method: 'POST', body: input }) })))()),
  getSettings: async () => readData(await send({ url: SETTINGS_URL })),
  updateSettings: (settings) => announceModeration((async () => readData(await send({ url: SETTINGS_URL, init: jsonInit({ method: 'PUT', body: settings }) })))()),
  listReports: async (params) => (await send({ url: `${REPORTS_URL}${toQuery({ ...params })}` })).json(),
  resolveReport: async (id) => readData(await send({ url: `${REPORTS_URL}/${id}/resolve`, init: jsonInit({ method: 'POST' }) })),
};
