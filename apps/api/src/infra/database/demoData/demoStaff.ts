// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { Application } from '@/app';
import { STAFF_ROLE, STAFF_STATUS } from '@/modules/staff/shared/permissions.constant';

import { LOCAL_IP } from './demoData.constant';

const REPLYING_ROLES: readonly string[] = [STAFF_ROLE.OWNER, STAFF_ROLE.MANAGER];

// The panel user the demo conversations are attended by.
export class DemoStaff {
  constructor(private readonly application: Application, private readonly tenantId: string, readonly staffId: string) {}

  static async find(params: { readonly application: Application; readonly tenantId: string }): Promise<DemoStaff | undefined> {
    const members = await params.application.services.staffUsersService.list(params.tenantId);
    const attendant = members.find((member) => member.status === STAFF_STATUS.ACTIVE && REPLYING_ROLES.includes(member.role));
    return attendant ? new DemoStaff(params.application, params.tenantId, attendant.id) : undefined;
  }

  async takeover(conversationId: string): Promise<void> {
    await this.application.services.conversationsService.takeover({ ...this.actor(), conversationId });
  }

  async reply(params: { readonly conversationId: string; readonly text: string }): Promise<void> {
    await this.application.services.conversationsService.sendStaffMessage({ ...this.actor(), ...params });
  }

  async release(conversationId: string): Promise<void> {
    await this.application.services.conversationsService.release({ ...this.actor(), conversationId });
  }

  private actor(): { readonly tenantId: string; readonly actorId: string; readonly ip: string } {
    return { tenantId: this.tenantId, actorId: this.staffId, ip: LOCAL_IP };
  }
}
