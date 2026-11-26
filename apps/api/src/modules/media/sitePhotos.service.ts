// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { SiteSettings } from '@/infra/database/schema';
import { buildTenantMediaUrl } from '@/modules/media/mediaUrl';
import type { ActorParams, TenantsService } from '@/modules/tenants/tenants.service';
import { NotFoundError, ValidationError } from '@/shared/errors/AppError';

import type { TenantMediaStore } from './tenantMedia.store';

// Hero and gallery photos of the company: ordered lists of media ids kept in the tenant's site settings.
export const PHOTO_KINDS = ['hero', 'gallery'] as const;
export type PhotoKind = (typeof PHOTO_KINDS)[number];

const MAXIMUM_PHOTOS: Readonly<Record<PhotoKind, number>> = { hero: 5, gallery: 24 };
const KEY_BY_KIND = { hero: 'heroPhotoIds', gallery: 'galleryPhotoIds' } as const;

export type SitePhoto = { readonly id: string; readonly url: string };
export type SitePhotos = Readonly<Record<PhotoKind, SitePhoto[]>>;

export function isPhotoKind(value: string): value is PhotoKind {
  return (PHOTO_KINDS as readonly string[]).includes(value);
}

export function buildSitePhotos(params: { readonly slug: string; readonly settings: SiteSettings }): SitePhotos {
  const toPhotos = (ids: readonly string[] | undefined): SitePhoto[] => (ids ?? []).map((id) => ({ id, url: buildTenantMediaUrl({ slug: params.slug, mediaId: id }) }));
  return { hero: toPhotos(params.settings.heroPhotoIds), gallery: toPhotos(params.settings.galleryPhotoIds) };
}

export class SitePhotosService {
  constructor(private readonly tenantsService: TenantsService, private readonly mediaStore: TenantMediaStore) {}

  async list(tenantId: string): Promise<SitePhotos> {
    const tenant = await this.tenantsService.findById(tenantId);
    return buildSitePhotos({ slug: tenant.slug, settings: tenant.siteSettings });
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
        await this.mediaStore.remove({ tenantId: params.tenantId, mediaId: params.mediaId, executor });
        return { ...current, [key]: ids.filter((id) => id !== params.mediaId) };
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
    return buildSitePhotos({ slug, settings });
  }
}
