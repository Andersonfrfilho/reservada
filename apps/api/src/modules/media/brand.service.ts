// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { BrandMediaIds } from '@/infra/database/schema';
import { buildTenantMediaUrl } from '@/modules/media/mediaUrl';
import type { ActorParams, TenantsService } from '@/modules/tenants/tenants.service';

import type { TenantMediaStore } from './tenantMedia.store';

// The brand belongs to the company (tenant), not to a unit: a future branch model keeps reading it from the tenant.
export const BRAND_SLOTS = ['logo', 'mark', 'light', 'favicon'] as const;
export type BrandSlot = (typeof BRAND_SLOTS)[number];

const KEY_BY_SLOT: Readonly<Record<BrandSlot, keyof BrandMediaIds>> = { logo: 'logoId', mark: 'markId', light: 'lightId', favicon: 'faviconId' };

export type BrandUrls = Readonly<Record<'logoUrl' | 'markUrl' | 'lightUrl' | 'faviconUrl', string | null>>;

export function isBrandSlot(value: string): value is BrandSlot {
  return (BRAND_SLOTS as readonly string[]).includes(value);
}

export function buildBrandUrls(params: { readonly slug: string; readonly brand: BrandMediaIds | undefined }): BrandUrls {
  const urlOf = (id: string | undefined): string | null => (id ? buildTenantMediaUrl({ slug: params.slug, mediaId: id }) : null);
  return {
    logoUrl: urlOf(params.brand?.logoId), markUrl: urlOf(params.brand?.markId),
    lightUrl: urlOf(params.brand?.lightId), faviconUrl: urlOf(params.brand?.faviconId),
  };
}

export class BrandService {
  constructor(private readonly tenantsService: TenantsService, private readonly mediaStore: TenantMediaStore) {}

  async get(tenantId: string): Promise<BrandUrls> {
    const tenant = await this.tenantsService.findById(tenantId);
    return buildBrandUrls({ slug: tenant.slug, brand: tenant.siteSettings.brand });
  }

  async replace(params: ActorParams & { readonly slot: BrandSlot; readonly bytes: Uint8Array }): Promise<BrandUrls> {
    const { id } = await this.mediaStore.save({ tenantId: params.tenantId, bytes: params.bytes, allowVector: true });
    return this.assign({ ...params, mediaId: id });
  }

  async clear(params: ActorParams & { readonly slot: BrandSlot }): Promise<BrandUrls> {
    return this.assign({ ...params, mediaId: undefined });
  }

  private async assign(params: ActorParams & { readonly slot: BrandSlot; readonly mediaId: string | undefined }): Promise<BrandUrls> {
    const tenant = await this.tenantsService.findById(params.tenantId);
    const key = KEY_BY_SLOT[params.slot];
    const previousId = tenant.siteSettings.brand?.[key];
    const brand: BrandMediaIds = { ...tenant.siteSettings.brand, [key]: params.mediaId };
    await this.tenantsService.patchSiteSettings({ ...params, patch: { brand } });
    if (previousId) await this.mediaStore.remove({ tenantId: params.tenantId, mediaId: previousId });
    return buildBrandUrls({ slug: tenant.slug, brand });
  }
}
