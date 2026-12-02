// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { OnCallContact } from '@/infra/database/schema';
import { AUDIT_ACTION, recordAudit } from '@/modules/staff/shared/audit';
import type { ActorParams, TenantsService } from '@/modules/tenants/tenants.service';
import type { Database } from '@/infra/database/connection';

const EMPTY_CONTACT: OnCallContact = { isEnabled: false, phone: '' };

export type OnCallView = { readonly isEnabled: boolean; readonly phone: string; readonly label: string };

// The company's on-call contact (Painel > Robô > Plantão): kept in the site settings, edited here and read by the robot.
export class OnCallService {
  constructor(private readonly database: Database, private readonly tenantsService: TenantsService) {}

  async view(tenantId: string): Promise<OnCallView> {
    const contact = (await this.tenantsService.getSiteSettings(tenantId)).onCallContact ?? EMPTY_CONTACT;
    return { isEnabled: contact.isEnabled, phone: contact.phone, label: contact.label ?? '' };
  }

  async update(params: ActorParams & { readonly contact: OnCallView }): Promise<OnCallView> {
    const { contact } = params;
    await this.tenantsService.mutateSiteSettings({
      ...params,
      mutate: async (current) => ({ ...current, onCallContact: { isEnabled: contact.isEnabled, phone: contact.phone, ...(contact.label === '' ? {} : { label: contact.label }) } }),
    });
    await recordAudit({ executor: this.database, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip, action: AUDIT_ACTION.BOT_SETTINGS_CHANGED, metadata: { onCallContact: contact.isEnabled ? 'enabled' : 'disabled' } });
    return this.view(params.tenantId);
  }

  // The contact the robot may show: switched on and with a valid number; undefined otherwise (the team answers at the next opening).
  async findActive(tenantId: string): Promise<{ readonly phone: string; readonly label: string } | undefined> {
    const contact = await this.view(tenantId);
    return contact.isEnabled && contact.phone !== '' ? { phone: contact.phone, label: contact.label } : undefined;
  }
}
