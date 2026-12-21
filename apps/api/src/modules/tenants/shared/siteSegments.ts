// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';

import type { DatabaseExecutor } from '@/infra/database/connection';
import { productImages } from '@/infra/database/schema/catalog';
import type { SiteSegmentSetting } from '@/infra/database/schema/tenants';
import { ValidationError } from '@/shared/errors/AppError';
import { isSegmentIndexable, RESERVED_SEGMENT_SLUGS, SEGMENT_SLUG_PATTERN } from '@/shared/site/segmentSlugs';

export { RESERVED_SEGMENT_SLUGS, SEGMENT_SLUG_PATTERN };
const MAXIMUM_SEGMENTS = 12;

const segmentShape = z.object({
  id: z.string().uuid(),
  slug: z.string().trim().regex(SEGMENT_SLUG_PATTERN, 'Use de 2 a 40 letras minúsculas, números e hífen').refine((slug) => !RESERVED_SEGMENT_SLUGS.has(slug), 'Este endereço já é usado pelo site'),
  isEnabled: z.boolean().default(false),
  title: z.string().trim().min(1).max(80),
  intro: z.string().trim().max(600).default(''),
  seoTitle: z.string().trim().max(70).default(''),
  seoDescription: z.string().trim().max(160).default(''),
  packageIds: z.array(z.string().trim().min(1).max(64)).max(30).default([]),
  // `null` from an API client means "no photo"; it is normalized to absent below.
  imageId: z.string().uuid().nullish(),
});

export const siteSegmentSchema = segmentShape.transform(({ imageId, ...rest }) => (imageId == null ? rest : { ...rest, imageId }));

// In the company pack a segment names its packages (`packageNames`, resolved to ids on import) and carries no photo id.
export const packSegmentSchema = segmentShape.omit({ packageIds: true, imageId: true }).extend({ packageNames: z.array(z.string().trim().min(1).max(160)).max(30).default([]) });

function refineUniqueSegments(segments: readonly { readonly id: string; readonly slug: string }[], context: z.RefinementCtx): void {
  const slugs = new Set<string>();
  const ids = new Set<string>();
  segments.forEach((segment, index) => {
    if (slugs.has(segment.slug)) context.addIssue({ code: 'custom', message: 'Este endereço já está em uso por outro segmento', path: [index, 'slug'] });
    if (ids.has(segment.id)) context.addIssue({ code: 'custom', message: 'Segmento repetido', path: [index, 'id'] });
    slugs.add(segment.slug);
    ids.add(segment.id);
  });
}

export const siteSegmentsSchema = z.array(siteSegmentSchema).max(MAXIMUM_SEGMENTS).superRefine(refineUniqueSegments);
export const packSegmentsSchema = z.array(packSegmentSchema).max(MAXIMUM_SEGMENTS).superRefine(refineUniqueSegments);

// BOLA: a segment may only point at packages and photos of the company that owns it; anything else is a 400 on that segment's field.
export function assertSegmentPackages(params: { readonly segments: readonly SiteSegmentSetting[]; readonly companyPackageIds: ReadonlySet<string> }): void {
  params.segments.forEach((segment, index) => {
    if (segment.packageIds.some((id) => !params.companyPackageIds.has(id))) {
      throw new ValidationError('Um dos pacotes do segmento não existe nesta empresa', { field: `segments.${index}.packageIds` });
    }
  });
}

// The Site form always sends every segment back, so a package deleted in the catalog must not make the whole save fail: ids a segment
// ALREADY stored and that no longer exist are dropped (the panel warns about them); an id that is new to the segment must exist (BOLA).
export function reconcileSegmentPackages(params: { readonly segments: readonly SiteSegmentSetting[]; readonly stored: readonly SiteSegmentSetting[] | undefined; readonly companyPackageIds: ReadonlySet<string> }): SiteSegmentSetting[] {
  const storedIdsOf = new Map((params.stored ?? []).map((segment) => [segment.id, new Set(segment.packageIds)]));
  const reconciled = params.segments.map((segment) => {
    const already = storedIdsOf.get(segment.id);
    return { ...segment, packageIds: segment.packageIds.filter((id) => params.companyPackageIds.has(id) || already?.has(id) !== true) };
  });
  assertSegmentPackages({ segments: reconciled, companyPackageIds: params.companyPackageIds });
  return reconciled;
}

// Same rule as the packages: a photo a segment ALREADY stored and that no longer exists (deleted in Site > Fotos) is dropped so the form can still be saved;
// a photo that is new to the segment must exist in this company (BOLA), otherwise 400 on that segment's field.
export async function reconcileSegmentImages(params: { readonly segments: readonly SiteSegmentSetting[]; readonly stored: readonly SiteSegmentSetting[] | undefined; readonly tenantId: string; readonly executor: DatabaseExecutor }): Promise<SiteSegmentSetting[]> {
  const wanted = [...new Set(params.segments.flatMap((segment) => (segment.imageId ? [segment.imageId] : [])))];
  const rows = wanted.length === 0 ? [] : await params.executor.select({ id: productImages.id }).from(productImages).where(and(eq(productImages.tenantId, params.tenantId), inArray(productImages.id, wanted)));
  const owned = new Set(rows.map((row) => row.id));
  const storedImageOf = new Map((params.stored ?? []).map((segment) => [segment.id, segment.imageId]));
  return params.segments.map((segment, index) => {
    if (segment.imageId === undefined || owned.has(segment.imageId)) return segment;
    if (storedImageOf.get(segment.id) === segment.imageId) {
      const { imageId: _gone, ...withoutImage } = segment;
      return withoutImage;
    }
    throw new ValidationError('A foto do segmento não existe nesta empresa', { field: `segments.${index}.imageId` });
  });
}

// Photos deleted from the site: the segments that used them stop pointing at them (same transaction as the deletion).
export function clearSegmentImages(params: { readonly segments: readonly SiteSegmentSetting[] | undefined; readonly mediaIds: ReadonlySet<string> }): SiteSegmentSetting[] | undefined {
  if (!params.segments) return undefined;
  return params.segments.map((segment) => {
    if (segment.imageId === undefined || !params.mediaIds.has(segment.imageId)) return segment;
    const { imageId: _removed, ...withoutImage } = segment;
    return withoutImage;
  });
}

// A segment page is indexed (listed in the sitemap) only while it is on AND lists at least one active package; a page with nothing to offer
// is still served for whoever has the link, but with noindex (see staticFiles) and out of the sitemap.
export function indexableSegmentSlugs(params: { readonly segments: readonly SiteSegmentSetting[] | undefined; readonly activePackageIds: ReadonlySet<string> }): readonly string[] {
  return (params.segments ?? []).filter((segment) => isSegmentIndexable(segment, params.activePackageIds)).map((segment) => segment.slug);
}
