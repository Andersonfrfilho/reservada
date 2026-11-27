// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { guestAccounts } from '@/infra/database/schema';
import type { TenantsService } from '@/modules/tenants/tenants.service';

import { GuestActivationRequiredError } from './guests.errors';

export const GUEST_ACTIVATION_MODE = { OPTIONAL: 'optional', REQUIRED: 'required' } as const;
export type GuestActivationMode = (typeof GUEST_ACTIVATION_MODE)[keyof typeof GUEST_ACTIVATION_MODE];

// Per company: `optional` (default) only shows the activation card; `required` makes the actions that change data wait for e-mail and phone.
export class GuestActivationService {
  constructor(private readonly database: Database, private readonly tenants: TenantsService) {}

  async modeOf(tenantId: string): Promise<GuestActivationMode> {
    const mode = (await this.tenants.getSiteSettings(tenantId)).guestActivation;
    return mode === GUEST_ACTIVATION_MODE.REQUIRED ? mode : GUEST_ACTIVATION_MODE.OPTIONAL;
  }

  async assertActivated(principal: { readonly tenantId: string; readonly guestId: string }): Promise<void> {
    if ((await this.modeOf(principal.tenantId)) !== GUEST_ACTIVATION_MODE.REQUIRED) return;
    const [row] = await this.database.select({ email: guestAccounts.emailVerifiedAt, phone: guestAccounts.phoneVerifiedAt }).from(guestAccounts)
      .where(and(eq(guestAccounts.id, principal.guestId), eq(guestAccounts.tenantId, principal.tenantId)));
    if (!row?.email || !row.phone) throw new GuestActivationRequiredError();
  }
}
