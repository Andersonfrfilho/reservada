// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { RecipientResolverPort } from '@adatechnology/notification-contracts';
import { and, eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { campaignLeads } from '@/infra/database/schema';
import { MAIL_LOCALE } from '@/modules/mail/mail.constant';

// A coupon lead is a recipient of its own: the module only knows the opaque id, and the address is read here at send time.
export function createLeadRecipientResolver(params: { readonly database: Database; readonly next: RecipientResolverPort }): RecipientResolverPort {
  return {
    resolve: async (request) => {
      const [lead] = await params.database.select({ email: campaignLeads.emailKey, name: campaignLeads.name }).from(campaignLeads)
        .where(and(eq(campaignLeads.id, request.userId), eq(campaignLeads.tenantId, request.companyId)));
      if (lead) return { email: lead.email, displayName: lead.name ?? lead.email, locale: MAIL_LOCALE };
      return params.next.resolve(request);
    },
  };
}
