// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { DatabaseExecutor } from '@/infra/database/connection';
import type { ActorParams, TenantsService } from '@/modules/tenants/tenants.service';

import { buildAmbientAudioUrl, withAudioId } from './ambientAudio';
import type { TenantMediaStore } from './tenantMedia.store';

export type AmbientAudioState = { readonly audioUrl: string | null };

// The company's own ambient track: one file per company, replaced or removed in one transaction under the tenant's row lock.
export class AmbientAudioService {
  constructor(private readonly tenantsService: TenantsService, private readonly mediaStore: TenantMediaStore) {}

  async get(tenantId: string): Promise<AmbientAudioState> {
    const tenant = await this.tenantsService.findById(tenantId);
    return { audioUrl: buildAmbientAudioUrl({ slug: tenant.slug, audioId: tenant.siteSettings.ambientSound?.audioId }) };
  }

  async replace(params: ActorParams & { readonly bytes: Uint8Array }): Promise<AmbientAudioState> {
    return this.assign({ ...params, resolveAudioId: async (executor) => (await this.mediaStore.save({ tenantId: params.tenantId, bytes: params.bytes, isAudio: true, executor })).id });
  }

  async clear(params: ActorParams): Promise<AmbientAudioState> {
    return this.assign({ ...params, resolveAudioId: async () => undefined });
  }

  private async assign(params: ActorParams & { readonly resolveAudioId: (executor: DatabaseExecutor) => Promise<string | undefined> }): Promise<AmbientAudioState> {
    const settings = await this.tenantsService.mutateSiteSettings({
      ...params,
      mutate: async (current, executor) => {
        const audioId = await params.resolveAudioId(executor);
        const previousId = current.ambientSound?.audioId;
        if (previousId) await this.mediaStore.remove({ tenantId: params.tenantId, mediaId: previousId, executor });
        return withAudioId({ settings: current, audioId });
      },
    });
    const { slug } = await this.tenantsService.findById(params.tenantId);
    return { audioUrl: buildAmbientAudioUrl({ slug, audioId: settings.ambientSound?.audioId }) };
  }
}
