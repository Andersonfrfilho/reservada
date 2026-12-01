// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { Database } from '@/infra/database/connection';
import { AUDIT_ACTION, recordAudit } from '@/modules/staff/shared/audit';
import type { ActorParams, TenantsService } from '@/modules/tenants/tenants.service';

import { readFlowTimeoutMinutes } from './flowTimeout';

export type FlowTimeoutView = { readonly minutes: number };

// How long a conversation may stop in the middle of a robot flow (Painel > Robô > Fluxos); kept in the site settings.
export class FlowTimeoutService {
  constructor(private readonly database: Database, private readonly tenantsService: TenantsService) {}

  async view(tenantId: string): Promise<FlowTimeoutView> {
    return { minutes: readFlowTimeoutMinutes((await this.tenantsService.getSiteSettings(tenantId)).flowTimeoutMinutes) };
  }

  async update(params: ActorParams & { readonly minutes: number }): Promise<FlowTimeoutView> {
    await this.tenantsService.mutateSiteSettings({ ...params, mutate: async (current) => ({ ...current, flowTimeoutMinutes: params.minutes }) });
    await recordAudit({ executor: this.database, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip, action: AUDIT_ACTION.BOT_SETTINGS_CHANGED, metadata: { flowTimeoutMinutes: params.minutes } });
    return this.view(params.tenantId);
  }
}
