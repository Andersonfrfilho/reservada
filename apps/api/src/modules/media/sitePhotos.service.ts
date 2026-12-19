// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { SiteSettings } from '@/infra/database/schema';
import { buildTenantMediaUrl } from '@/modules/media/mediaUrl';
import type { ActorParams, TenantsService } from '@/modules/tenants/tenants.service';
import { NotFoundError, ValidationError } from '@/shared/errors/AppError';

import { clearSegmentImages } from '@/modules/tenants/shared/siteSegments';

import type { ImageEdit } from './imageEdit.schema';
import type { FocalPoint, MediaVersion, MediaVersionsStore } from './mediaVersions.store';
import type { TenantMediaStore } from './tenantMedia.store';

// Hero, gallery, restaurant and common photos of the company: ordered lists of media ids kept in the tenant's site settings.
export const PHOTO_KINDS = ['hero', 'gallery', 'restaurant', 'common'] as const;
export type PhotoKind = (typeof PHOTO_KINDS)[number];

const MAXIMUM_PHOTOS: Readonly<Record<PhotoKind, number>> = { hero: 5, gallery: 24, restaurant: 12, common: 200 };
const KEY_BY_KIND = { hero: 'heroPhotoIds', gallery: 'galleryPhotoIds', restaurant: 'restaurantPhotoIds', common: 'commonPhotoIds' } as const;

const CENTER: FocalPoint = { x: 0.5, y: 0.5 };

// `id` is the photo's stable id (the original upload); `url` always serves the current version, `originalUrl` the untouched original.
export type SitePhoto = {
  readonly id: string;
  readonly url: string;
  readonly originalUrl: string;
  readonly altText: string;
  readonly focalPoint: FocalPoint;
  readonly versionCount: number;
  readonly isEdited: boolean;
  readonly edit: ImageEdit | null;
};
export type SitePhotos = Readonly<Record<PhotoKind, SitePhoto[]>>;

export function isPhotoKind(value: string): value is PhotoKind {
  return (PHOTO_KINDS as readonly string[]).includes(value);
}

type CurrentVersions = Map<string, MediaVersion & { readonly versionCount: number }>;

export function buildSitePhotos(params: { readonly slug: string; readonly settings: SiteSettings; readonly versions: CurrentVersions }): SitePhotos {
  const toPhotos = (ids: readonly string[] | undefined): SitePhoto[] => (ids ?? []).map((id) => {
    const current = params.versions.get(id);
    return {
      id, url: buildTenantMediaUrl({ slug: params.slug, mediaId: current?.mediaId ?? id }), originalUrl: buildTenantMediaUrl({ slug: params.slug, mediaId: id }),
      altText: current?.altText ?? '', focalPoint: current?.focalPoint ?? CENTER, versionCount: current?.versionCount ?? 1,
      isEdited: current !== undefined && !current.isOriginal, edit: current?.edit ?? null,
    };
  });
  return { hero: toPhotos(params.settings.heroPhotoIds), gallery: toPhotos(params.settings.galleryPhotoIds), restaurant: toPhotos(params.settings.restaurantPhotoIds), common: toPhotos(params.settings.commonPhotoIds) };
}

export class SitePhotosService {
  constructor(private readonly tenantsService: TenantsService, private readonly mediaStore: TenantMediaStore, private readonly versionsStore: MediaVersionsStore) {}

  async list(tenantId: string): Promise<SitePhotos> {
    const tenant = await this.tenantsService.findById(tenantId);
    return this.describe({ tenantId, slug: tenant.slug, settings: tenant.siteSettings });
  }

  // The public site shows the same photos: current version, alt text and focal point.
  async describe(params: { readonly tenantId: string; readonly slug: string; readonly settings: SiteSettings }): Promise<SitePhotos> {
    const assetIds = [...(params.settings.heroPhotoIds ?? []), ...(params.settings.galleryPhotoIds ?? []), ...(params.settings.restaurantPhotoIds ?? []), ...(params.settings.commonPhotoIds ?? [])];
    const versions = await this.versionsStore.currentByAsset({ tenantId: params.tenantId, assetIds });
    return buildSitePhotos({ slug: params.slug, settings: params.settings, versions });
  }

  async add(params: ActorParams & { readonly kind: PhotoKind; readonly bytes: Uint8Array }): Promise<SitePhotos> {
    const key = KEY_BY_KIND[params.kind];
    return this.change({
      ...params,
      apply: async (current, executor) => {
        const ids = current[key] ?? [];
        if (ids.length >= MAXIMUM_PHOTOS[params.kind]) throw new ValidationError(`Limite de ${MAXIMUM_PHOTOS[params.kind]} fotos nesta área`);
        const { id } = await this.mediaStore.save({ tenantId: params.tenantId, bytes: params.bytes, executor });
        return { ...current, [key]: [...ids, id] };
      },
    });
  }

  async remove(params: ActorParams & { readonly kind: PhotoKind; readonly mediaId: string }): Promise<SitePhotos> {
    const key = KEY_BY_KIND[params.kind];
    return this.change({
      ...params,
      apply: async (current, executor) => {
        const ids = current[key] ?? [];
        if (!ids.includes(params.mediaId)) throw new NotFoundError('Foto');
        const versionMediaIds = await this.versionsStore.removeAsset({ tenantId: params.tenantId, assetId: params.mediaId, executor });
        for (const mediaId of new Set([params.mediaId, ...versionMediaIds])) await this.mediaStore.remove({ tenantId: params.tenantId, mediaId, executor });
        const segments = clearSegmentImages({ segments: current.segments, mediaIds: new Set([params.mediaId, ...versionMediaIds]) });
        return { ...current, [key]: ids.filter((id) => id !== params.mediaId), ...(segments ? { segments } : {}) };
      },
    });
  }

  // Saves an edited copy as a new version; the original and earlier versions stay.
  async addVersion(params: ActorParams & { readonly kind: PhotoKind; readonly assetId: string; readonly bytes: Uint8Array; readonly edit: ImageEdit }): Promise<SitePhotos> {
    const key = KEY_BY_KIND[params.kind];
    return this.change({
      ...params,
      apply: async (current, executor) => {
        if (!(current[key] ?? []).includes(params.assetId)) throw new NotFoundError('Foto');
        const { id: mediaId } = await this.mediaStore.save({ tenantId: params.tenantId, bytes: params.bytes, executor });
        await this.versionsStore.addVersion({ tenantId: params.tenantId, assetId: params.assetId, mediaId, edit: params.edit, executor });
        return current;
      },
    });
  }

  async revertToOriginal(params: ActorParams & { readonly kind: PhotoKind; readonly assetId: string }): Promise<SitePhotos> {
    const key = KEY_BY_KIND[params.kind];
    return this.change({
      ...params,
      apply: async (current, executor) => {
        if (!(current[key] ?? []).includes(params.assetId)) throw new NotFoundError('Foto');
        const reverted = await this.versionsStore.revertToOriginal({ tenantId: params.tenantId, assetId: params.assetId, executor });
        if (!reverted) throw new ValidationError('Esta foto ainda não foi editada');
        return current;
      },
    });
  }

  async removeMany(params: ActorParams & { readonly kind: PhotoKind; readonly mediaIds: readonly string[] }): Promise<SitePhotos> {
    const key = KEY_BY_KIND[params.kind];
    return this.change({
      ...params,
      apply: async (current, executor) => {
        const ids = current[key] ?? [];
        const unique = [...new Set(params.mediaIds)];
        if (unique.length === 0 || unique.some((id) => !ids.includes(id))) throw new NotFoundError('Foto');
        // One transaction on the locked settings row: the deletes must run in order.
        for (const assetId of unique) {
          const versionMediaIds = await this.versionsStore.removeAsset({ tenantId: params.tenantId, assetId, executor });
          for (const mediaId of new Set([assetId, ...versionMediaIds])) await this.mediaStore.remove({ tenantId: params.tenantId, mediaId, executor });
        }
        return { ...current, [key]: ids.filter((id) => !unique.includes(id)) };
      },
    });
  }

  // Moves photos between hero and gallery keeping the same media row; the target receives them at the end, in their current order.
  async move(params: ActorParams & { readonly kind: PhotoKind; readonly to: PhotoKind; readonly mediaIds: readonly string[] }): Promise<SitePhotos> {
    if (params.kind === params.to) throw new ValidationError('Escolha a outra área');
    const fromKey = KEY_BY_KIND[params.kind];
    const toKey = KEY_BY_KIND[params.to];
    return this.change({
      ...params,
      apply: async (current) => {
        const fromIds = current[fromKey] ?? [];
        const toIds = current[toKey] ?? [];
        const moved = fromIds.filter((id) => params.mediaIds.includes(id));
        if (moved.length === 0 || moved.length !== new Set(params.mediaIds).size) throw new NotFoundError('Foto');
        if (toIds.length + moved.length > MAXIMUM_PHOTOS[params.to]) throw new ValidationError(`Limite de ${MAXIMUM_PHOTOS[params.to]} fotos nesta área`);
        return { ...current, [fromKey]: fromIds.filter((id) => !moved.includes(id)), [toKey]: [...toIds, ...moved] };
      },
    });
  }

  async reorder(params: ActorParams & { readonly kind: PhotoKind; readonly ids: readonly string[] }): Promise<SitePhotos> {
    const key = KEY_BY_KIND[params.kind];
    return this.change({
      ...params,
      apply: async (current) => {
        const ids = current[key] ?? [];
        const isSameSet = params.ids.length === ids.length && new Set(params.ids).size === ids.length && params.ids.every((id) => ids.includes(id));
        if (!isSameSet) throw new ValidationError('A nova ordem precisa ter exatamente as fotos atuais');
        return { ...current, [key]: [...params.ids] };
      },
    });
  }

  private async change(params: ActorParams & { readonly apply: Parameters<TenantsService['mutateSiteSettings']>[0]['mutate'] }): Promise<SitePhotos> {
    const settings = await this.tenantsService.mutateSiteSettings({ tenantId: params.tenantId, actorId: params.actorId, ip: params.ip, mutate: params.apply });
    const { slug } = await this.tenantsService.findById(params.tenantId);
    return this.describe({ tenantId: params.tenantId, slug, settings });
  }
}
