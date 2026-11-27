// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { CustomerModule } from '@adatechnology/customer-module';

import type { Database } from '@/infra/database/connection';
import { addCustomerTag } from '@/modules/customers/customerAnnotations.routes';
import type { CustomersSyncService } from '@/modules/customers/customersSync.service';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';

import type { CampaignsService, LeadCapturedEvent } from './campaigns.service';

const logger = createLogger('campaigns');

export type CouponMail = {
  readonly tenantId: string;
  readonly leadId: string;
  readonly email: string;
  readonly name: string | null;
  readonly couponCode: string;
  readonly discountPercent: number;
  readonly validTo: string | null;
  readonly terms: string;
};

export type CampaignLeadFollowUpDependencies = {
  readonly database: Database;
  readonly campaigns: CampaignsService;
  readonly customers: CustomerModule;
  readonly customersSync: CustomersSyncService;
  readonly sendCouponMail: (mail: CouponMail) => Promise<void>;
};

// After a lead is stored: link the customer by phone, tag it, and e-mail the coupon. Each step is best effort and logs ids only
// (never phone, e-mail or name): a failure here must not take back the coupon the person already saw on screen.
export function createLeadFollowUp(dependencies: CampaignLeadFollowUpDependencies): (event: LeadCapturedEvent) => Promise<void> {
  const { campaigns, customers, customersSync } = dependencies;

  async function linkAndTag(event: LeadCapturedEvent): Promise<void> {
    const linked = await customersSync.link({ tenantId: event.tenantId, phone: event.lead.phone, name: event.lead.name ?? undefined, email: event.lead.email });
    if (!linked) return;
    await campaigns.linkCustomer({ tenantId: event.tenantId, leadId: event.leadId, customerId: linked.id });
    await addCustomerTag({ customers, tenantId: event.tenantId, customerId: linked.id, tag: event.campaign.leadTag });
  }

  return async (event) => {
    const steps = await Promise.allSettled([
      linkAndTag(event),
      dependencies.sendCouponMail({
        tenantId: event.tenantId, leadId: event.leadId, email: event.lead.email, name: event.lead.name, couponCode: event.campaign.couponCode,
        discountPercent: event.campaign.discountPercent, validTo: event.campaign.validTo, terms: event.campaign.terms,
      }),
    ]);
    for (const step of steps) if (step.status === 'rejected') logger.warn('campaign lead follow-up failed', { leadId: event.leadId, error: describeError(step.reason) });
  };
}
