// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { DatabaseExecutor } from '@/infra/database/connection';
import type { BrandMediaIds } from '@/infra/database/schema';
import { buildTenantMediaUrl } from '@/modules/media/mediaUrl';
import type { ActorParams, TenantsService } from '@/modules/tenants/tenants.service';

import { cleanFigureCutout } from './figureCutout';
import type { TenantMediaStore } from './tenantMedia.store';

// The brand belongs to the company (tenant), not to a unit: a future branch model keeps reading it from the tenant.
export const BRAND_SLOTS = ['logo', 'mark', 'light', 'favicon', 'assistantAvatar', 'assistantFigure'] as const;
export type BrandSlot = (typeof BRAND_SLOTS)[number];

const KEY_BY_SLOT: Readonly<Record<BrandSlot, keyof BrandMediaIds>> = { logo: 'logoId', mark: 'markId', light: 'lightId', favicon: 'faviconId', assistantAvatar: 'assistantAvatarId', assistantFigure: 'assistantFigureId' };

export type BrandUrls = Readonly<Record<'logoUrl' | 'markUrl' | 'lightUrl' | 'faviconUrl' | 'assistantAvatarUrl' | 'assistantFigureUrl', string | null>>;

export function isBrandSlot(value: string): value is BrandSlot {
  return (BRAND_SLOTS as readonly string[]).includes(value);
}

export function buildBrandUrls(params: { readonly slug: string; readonly brand: BrandMediaIds | undefined }): BrandUrls {
  const urlOf = (id: string | undefined): string | null => (id ? buildTenantMediaUrl({ slug: params.slug, mediaId: id }) : null);
  return {
    logoUrl: urlOf(params.brand?.logoId), markUrl: urlOf(params.brand?.markId),
    lightUrl: urlOf(params.brand?.lightId), faviconUrl: urlOf(params.brand?.faviconId),
    assistantAvatarUrl: urlOf(params.brand?.assistantAvatarId), assistantFigureUrl: urlOf(params.brand?.assistantFigureId),
  };
}

export class BrandService {
  constructor(
    private readonly tenantsService: TenantsService,
    private readonly mediaStore: TenantMediaStore,
    private readonly onFaviconChanged: () => void = () => undefined,
  ) {}

  async get(tenantId: string): Promise<BrandUrls> {
    const tenant = await this.tenantsService.findById(tenantId);
    return buildBrandUrls({ slug: tenant.slug, brand: tenant.siteSettings.brand });
  }

  async replace(params: ActorParams & { readonly slot: BrandSlot; readonly bytes: Uint8Array }): Promise<BrandUrls> {
    // The figure peeks over the page: stray bits of its original background are cleared before it is stored.
    const bytes = params.slot === 'assistantFigure' ? await cleanFigureCutout(params.bytes) : params.bytes;
    return this.assign({
      ...params,
      resolveMediaId: async (executor) => (await this.mediaStore.save({ tenantId: params.tenantId, bytes, allowVector: true, executor })).id,
    });
  }

  // Figures stored before the clean-up existed: run once at boot, idempotent (a clean figure is left as it is).
  async repairAssistantFigure(tenantId: string): Promise<boolean> {
    const tenant = await this.tenantsService.findById(tenantId);
    const mediaId = tenant.siteSettings.brand?.assistantFigureId;
    if (!mediaId) return false;
    const media = await this.mediaStore.find({ tenantId, mediaId });
    if (!media || !media.mime.startsWith('image/')) return false;
    const cleaned = await cleanFigureCutout(media.bytes);
    if (cleaned === media.bytes) return false;
    await this.assign({
      tenantId, actorId: undefined, ip: 'system', slot: 'assistantFigure',
      resolveMediaId: async (executor) => (await this.mediaStore.save({ tenantId, bytes: cleaned, executor })).id,
    });
    return true;
  }

  async clear(params: ActorParams & { readonly slot: BrandSlot }): Promise<BrandUrls> {
    return this.assign({ ...params, resolveMediaId: async () => undefined });
  }

  // Save, point the slot at the new image and drop the old one in one transaction under the tenant's row lock.
  private async assign(params: Omit<ActorParams, 'actorId'> & { readonly actorId: string | undefined; readonly slot: BrandSlot; readonly resolveMediaId: (executor: DatabaseExecutor) => Promise<string | undefined> }): Promise<BrandUrls> {
    const key = KEY_BY_SLOT[params.slot];
    const settings = await this.tenantsService.mutateSiteSettings({
      ...params,
      mutate: async (current, executor) => {
        const mediaId = await params.resolveMediaId(executor);
        const previousId = current.brand?.[key];
        if (previousId) await this.mediaStore.remove({ tenantId: params.tenantId, mediaId: previousId, executor });
        return { ...current, brand: { ...current.brand, [key]: mediaId } };
      },
    });
    if (params.slot === 'favicon') this.onFaviconChanged();
    const { slug } = await this.tenantsService.findById(params.tenantId);
    return buildBrandUrls({ slug, brand: settings.brand });
  }
}
