// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { BrandMediaIds, SiteSettings } from '@/infra/database/schema';
import { withAudioId } from '@/modules/media/ambientAudio';
import type { TenantMediaStore } from '@/modules/media/tenantMedia.store';

import { tally, type SyncContext } from './tenantPack.types';

const MEDIA_IMPORT_IP = 'tenant-import';
const BRAND_KEYS = { logo: 'logoId', mark: 'markId', light: 'lightId', favicon: 'faviconId', assistantAvatar: 'assistantAvatarId', assistantFigure: 'assistantFigureId' } as const;
const PHOTO_KEYS = { hero: 'heroPhotoIds', gallery: 'galleryPhotoIds', restaurant: 'restaurantPhotoIds', common: 'commonPhotoIds' } as const;
const MEDIA_URL_PATTERN = /\/media\/([0-9a-f-]{36})$/;

type Existing = { readonly tenantId: string; readonly mediaStore: TenantMediaStore };

async function sameBytes(params: Existing & { readonly mediaId: string | undefined; readonly bytes: Uint8Array }): Promise<boolean> {
  if (!params.mediaId) return false;
  const stored = await params.mediaStore.find({ tenantId: params.tenantId, mediaId: params.mediaId });
  return stored !== undefined && Buffer.from(params.bytes).equals(stored.bytes);
}

export function mediaIdOfUrl(url: string | null | undefined): string | undefined {
  return url?.match(MEDIA_URL_PATTERN)?.[1];
}

// Brand slots, the ambient audio and the hero/gallery lists: an image identical to the stored one is left alone, anything else is replaced in one locked change.
export async function syncTenantMedia(context: SyncContext): Promise<void> {
  const { tenant, images } = context.pack;
  const { tenantsService, mediaStore } = context.services;
  const stored = context.tenantId ? (await tenantsService.findById(context.tenantId)).siteSettings : undefined;
  const base = { tenantId: context.tenantId ?? '', mediaStore };
  const brandChanges = (await Promise.all(Object.entries(BRAND_KEYS).map(async ([slot, key]) => {
    const path = tenant.brand[slot as keyof typeof BRAND_KEYS];
    const bytes = path ? images.get(path) : undefined;
    if (!bytes) return undefined;
    const isSame = context.tenantId !== undefined && await sameBytes({ ...base, mediaId: stored?.brand?.[key], bytes });
    tally(context, 'brand', isSame ? 'unchanged' : stored?.brand?.[key] ? 'updated' : 'created');
    return isSame ? undefined : { key, bytes };
  }))).flatMap((change) => (change ? [change] : []));
  const audioPath = tenant.siteSettings.ambientSound?.audioFile;
  const audioBytes = audioPath ? images.get(audioPath) : undefined;
  const storedAudioId = stored?.ambientSound?.audioId;
  const isAudioSame = audioBytes !== undefined && context.tenantId !== undefined && await sameBytes({ ...base, mediaId: storedAudioId, bytes: audioBytes });
  if (audioBytes) tally(context, 'brand', isAudioSame ? 'unchanged' : storedAudioId ? 'updated' : 'created');
  const audioChange = audioBytes && !isAudioSame ? audioBytes : undefined;
  const photoChanges = (await Promise.all((['hero', 'gallery', 'restaurant', 'common'] as const).map(async (kind) => {
    const key = PHOTO_KEYS[kind];
    const desired = tenant.photos[kind].flatMap((path) => { const bytes = images.get(path); return bytes ? [bytes] : []; });
    if (desired.length === 0) return undefined;
    const storedIds = stored?.[key] ?? [];
    const sameFlags = await Promise.all(desired.map((bytes, index) => (context.tenantId ? sameBytes({ ...base, mediaId: storedIds[index], bytes }) : Promise.resolve(false))));
    const isSame = sameFlags.every(Boolean) && storedIds.length === desired.length;
    desired.forEach((_bytes, index) => tally(context, 'photos', isSame ? 'unchanged' : storedIds[index] ? 'updated' : 'created'));
    // Photos past the end of the pack's list are dropped with the rest of the old list.
    if (storedIds.length > desired.length) tally(context, 'photos', 'removed', storedIds.length - desired.length);
    return isSame ? undefined : { key, desired };
  }))).flatMap((change) => (change ? [change] : []));
  if (context.isDryRun || !context.tenantId || (brandChanges.length === 0 && photoChanges.length === 0 && !audioChange)) return;
  await tenantsService.mutateSiteSettings({
    tenantId: context.tenantId, actorId: undefined, ip: MEDIA_IMPORT_IP,
    mutate: async (current, executor) => {
      const next: { -readonly [Key in keyof SiteSettings]: SiteSettings[Key] } = { ...current };
      const brand: { -readonly [Key in keyof BrandMediaIds]: BrandMediaIds[Key] } = { ...current.brand };
      const tenantId = context.tenantId ?? '';
      for (const change of brandChanges) {
        const previousId = brand[change.key];
        brand[change.key] = (await mediaStore.save({ tenantId, bytes: change.bytes, allowVector: true, executor })).id;
        if (previousId) await mediaStore.remove({ tenantId, mediaId: previousId, executor });
      }
      for (const change of photoChanges) {
        const ids = await Promise.all(change.desired.map(async (bytes) => (await mediaStore.save({ tenantId, bytes, executor })).id));
        await Promise.all((current[change.key] ?? []).map((mediaId) => mediaStore.remove({ tenantId, mediaId, executor })));
        next[change.key] = ids;
      }
      const withBrand = { ...next, ...(brandChanges.length > 0 ? { brand } : {}) };
      if (!audioChange) return withBrand;
      const previousAudioId = current.ambientSound?.audioId;
      const audioId = (await mediaStore.save({ tenantId, bytes: audioChange, isAudio: true, executor })).id;
      if (previousAudioId) await mediaStore.remove({ tenantId, mediaId: previousAudioId, executor });
      return withAudioId({ settings: withBrand, audioId });
    },
  });
}
