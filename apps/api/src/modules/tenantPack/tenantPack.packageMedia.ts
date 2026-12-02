// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { PackageView } from '@/modules/catalog/packages.service';
import { buildTenantMediaUrl } from '@/modules/media/mediaUrl';

import { mediaIdOfUrl } from './tenantPack.mediaSync';
import type { PackageFile } from './tenantPack.schema';
import type { SyncContext } from './tenantPack.types';

type DesiredPackage = PackageFile[number];

// One gallery slot: a stored photo with the same bytes is kept, anything else is uploaded.
type GallerySlot = { readonly url: string } | { readonly bytes: Uint8Array };

export type PackageMediaPlan = {
  readonly cover: 'keep' | 'replace' | 'remove';
  readonly coverBytes: Uint8Array | undefined;
  readonly gallery: readonly GallerySlot[] | undefined;
  readonly removedGalleryUrls: readonly string[];
  readonly isSame: boolean;
  readonly removedCount: number;
};

async function bytesOf(params: { readonly context: SyncContext; readonly tenantId: string | undefined; readonly url: string | null | undefined }): Promise<Buffer | undefined> {
  const mediaId = mediaIdOfUrl(params.url);
  if (!params.tenantId || !mediaId) return undefined;
  return (await params.context.services.mediaStore.find({ tenantId: params.tenantId, mediaId }))?.bytes;
}

// The pack owns the photos of its packages: the cover and the gallery end up exactly as listed (same bytes = untouched),
// and a photo no longer listed is taken off (a package without `photoFile` loses its cover).
export async function planPackageMedia(params: { readonly context: SyncContext; readonly tenantId: string | undefined; readonly desired: DesiredPackage; readonly current: PackageView | undefined }): Promise<PackageMediaPlan> {
  const { context, tenantId, desired, current } = params;
  const coverBytes = desired.photoFile ? context.pack.images.get(desired.photoFile) : undefined;
  const storedCover = await bytesOf({ context, tenantId, url: current?.photoUrl });
  const hasCover = Boolean(current?.photoUrl);
  const cover = coverBytes === undefined
    ? (hasCover ? 'remove' : 'keep')
    : (storedCover !== undefined && Buffer.from(coverBytes).equals(storedCover) ? 'keep' : 'replace');
  if (!desired.details) {
    return { cover, coverBytes, gallery: undefined, removedGalleryUrls: [], isSame: cover === 'keep', removedCount: cover === 'remove' ? 1 : 0 };
  }
  const stored = current?.details.content.gallery ?? [];
  const storedBytes = await Promise.all(stored.map((url) => bytesOf({ context, tenantId, url })));
  const used = new Set<number>();
  const gallery: GallerySlot[] = desired.details.content.galleryFiles.flatMap((file): GallerySlot[] => {
    const bytes = context.pack.images.get(file);
    if (!bytes) return [];
    const match = storedBytes.findIndex((candidate, index) => !used.has(index) && candidate !== undefined && Buffer.from(bytes).equals(candidate));
    if (match < 0) return [{ bytes }];
    used.add(match);
    return [{ url: stored[match] ?? '' }];
  });
  const removedGalleryUrls = stored.filter((_url, index) => !used.has(index));
  const isGallerySame = gallery.length === stored.length && gallery.every((slot, index) => 'url' in slot && slot.url === stored[index]);
  return {
    cover, coverBytes, gallery, removedGalleryUrls, isSame: cover === 'keep' && isGallerySame,
    removedCount: (cover === 'remove' ? 1 : 0) + removedGalleryUrls.length,
  };
}

// Uploads what is new and returns the final URLs; the media of removed photos is deleted after the package is saved.
export async function uploadPackageMedia(params: { readonly context: SyncContext; readonly tenantId: string; readonly plan: PackageMediaPlan }): Promise<{ readonly coverUrl: string | undefined; readonly gallery: readonly string[] | undefined }> {
  const { context, tenantId, plan } = params;
  const { mediaStore } = context.services;
  const slug = context.pack.tenant.slug;
  const upload = async (bytes: Uint8Array): Promise<string> => buildTenantMediaUrl({ slug, mediaId: (await mediaStore.save({ tenantId, bytes })).id });
  const coverUrl = plan.cover === 'replace' && plan.coverBytes ? await upload(plan.coverBytes) : undefined;
  if (!plan.gallery) return { coverUrl, gallery: undefined };
  const gallery: string[] = [];
  for (const slot of plan.gallery) gallery.push('url' in slot ? slot.url : await upload(slot.bytes));
  return { coverUrl, gallery };
}

export async function removeReplacedMedia(params: { readonly context: SyncContext; readonly tenantId: string; readonly urls: readonly (string | null | undefined)[] }): Promise<void> {
  const ids = params.urls.map((url) => mediaIdOfUrl(url)).filter((id): id is string => id !== undefined);
  for (const mediaId of ids) await params.context.services.mediaStore.remove({ tenantId: params.tenantId, mediaId });
}
