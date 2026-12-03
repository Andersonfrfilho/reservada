// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { buildTagLabels, normalizeTags, type Post, type PostSummary } from '@adatechnology/content-contracts';

import { classifyTenantMedia } from '@/modules/media/tenantMedia.store';

import { resolveBodyImages } from './tenantPack.newsImages';
import { NEWS_STATUS, type NewsFile } from './tenantPack.schema';
import { inSequence, tally, type SyncContext } from './tenantPack.types';

type NewsEntry = NewsFile[number];

const SEARCH_PAGE_SIZE = 100;
const PUBLISHED_STATUS = 'published';

async function findPostBySlug(params: { readonly context: SyncContext; readonly tenantId: string; readonly slug: string }): Promise<PostSummary | undefined> {
  const page = await params.context.services.content.useCases.listPosts.execute({ companyId: params.tenantId, search: params.slug, pageSize: SEARCH_PAGE_SIZE });
  return page.data.find((item) => item.slug === params.slug);
}

async function uploadPackImage(params: { readonly context: SyncContext; readonly tenantId: string; readonly path: string | undefined; readonly kind: 'cover' | 'body' }): Promise<string | undefined> {
  const bytes = params.path ? params.context.pack.images.get(params.path) : undefined;
  const { uploadCoverImage, uploadImage } = params.context.services.content.useCases;
  const useCase = params.kind === 'cover' ? uploadCoverImage : uploadImage;
  if (!bytes || !useCase) return undefined;
  const { mime } = classifyTenantMedia({ bytes, allowVector: false });
  return (await useCase.execute({ companyId: params.tenantId, bytes, mimeType: mime })).url;
}

function isSameInstant(left: string | null | undefined, right: string | undefined): boolean {
  return right === undefined || (left != null && new Date(left).getTime() === new Date(right).getTime());
}

// jsonb does not keep the key order, so labels are compared as sorted entries.
function isSameLabels(left: Readonly<Record<string, string>> | undefined, right: Readonly<Record<string, string>>): boolean {
  const sorted = (labels: Readonly<Record<string, string>>) => JSON.stringify(Object.entries(labels).sort(([a], [b]) => a.localeCompare(b)));
  return sorted(left ?? {}) === sorted(right);
}

function isUpToDate(params: { readonly existing: Post; readonly entry: NewsEntry }): boolean {
  const { existing, entry } = params;
  const isPublished = existing.status === PUBLISHED_STATUS;
  return existing.title === entry.title && existing.excerpt === entry.excerpt && existing.body === entry.body
    && existing.authorName === (entry.authorName ?? null) && existing.coverImageAlt === (entry.coverAlt ?? null)
    && JSON.stringify(existing.tags) === JSON.stringify(normalizeTags(entry.tags))
    && isSameLabels(existing.tagLabels, buildTagLabels({ typed: entry.tags }))
    && isPublished === (entry.status === NEWS_STATUS.PUBLISHED) && isSameInstant(existing.publishedAt, entry.publishedAt)
    && (existing.coverImageUrl !== null || !entry.coverFile);
}

async function syncStatus(params: { readonly context: SyncContext; readonly tenantId: string; readonly post: Post; readonly entry: NewsEntry }): Promise<void> {
  const { publishPost, unpublishPost } = params.context.services.content.useCases;
  const reference = { companyId: params.tenantId, id: params.post.id };
  const isPublished = params.post.status === PUBLISHED_STATUS;
  if (params.entry.status === NEWS_STATUS.DRAFT) {
    if (isPublished) await unpublishPost.execute(reference);
    return;
  }
  if (!isPublished || !isSameInstant(params.post.publishedAt, params.entry.publishedAt)) {
    await publishPost.execute({ ...reference, input: params.entry.publishedAt ? { publishedAt: params.entry.publishedAt } : {} });
  }
}

async function syncPost(params: { readonly context: SyncContext; readonly tenantId: string; readonly entry: NewsEntry }): Promise<void> {
  const { context, entry, tenantId } = params;
  const { createPost, getPost, updatePost } = context.services.content.useCases;
  const summary = await findPostBySlug({ context, tenantId, slug: entry.slug });
  const existing = summary ? await getPost.execute({ companyId: tenantId, id: summary.id }) : undefined;
  const upload = (params: { readonly path: string | undefined; readonly kind: 'cover' | 'body' }) => uploadPackImage({ context, tenantId, ...params });
  const body = await resolveBodyImages({ body: entry.body, existingBody: existing?.body, upload: (path) => upload({ path, kind: 'body' }) });
  if (existing && isUpToDate({ existing, entry: { ...entry, body } })) {
    tally(context, 'newsPost', 'unchanged');
    return;
  }
  // The cover is set once: re-uploading would pile up identical images, so an existing cover is left alone.
  const coverImageUrl = existing?.coverImageUrl ?? await upload({ path: entry.coverFile, kind: 'cover' });
  const fields = {
    title: entry.title, excerpt: entry.excerpt, body, tags: entry.tags, authorName: entry.authorName ?? null,
    coverImageUrl: coverImageUrl ?? null, coverImageAlt: entry.coverAlt ?? null,
  };
  const post = existing
    ? await updatePost.execute({ companyId: tenantId, id: existing.id, input: fields })
    : await createPost.execute({ companyId: tenantId, input: { ...fields, slug: entry.slug } });
  await syncStatus({ context, tenantId, post, entry });
  tally(context, 'newsPost', existing ? 'updated' : 'created');
}

// Posts go through the content-module use cases, never raw INSERT; idempotent by slug.
export async function syncNews(context: SyncContext): Promise<void> {
  const { tenantId } = context;
  if (context.isDryRun || !tenantId) {
    tally(context, 'newsPost', tenantId ? 'unchanged' : 'created', context.pack.news.length);
    return;
  }
  await inSequence(context.pack.news, (entry) => syncPost({ context, tenantId, entry }));
}
