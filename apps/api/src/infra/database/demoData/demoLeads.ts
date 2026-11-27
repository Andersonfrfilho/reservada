// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq, like } from 'drizzle-orm';

import { campaignLeads, couponCampaigns } from '../schema';
import type { Database } from '../connection';
import { DEMO_EMAIL_DOMAIN, DEMO_FIRST_NAMES, DEMO_PHONE_PREFIX, DEMO_SURNAME } from './demoData.constant';

const DEMO_LEAD_COUNT = 8;
const DEMO_LEAD_PHONE_START = 101;
const DEMO_CAMPAIGN_CODE = 'DEMO20';
const DAY_MS = 86_400_000;

// People who "asked for the coupon" so the Campanhas list has something to show. The campaign row is created OFF when the company has none
// (a lead needs one); it stays after `demo-clear`, which removes only the leads found by the demo phone prefix.
export async function seedDemoLeads(params: { readonly database: Database; readonly tenantId: string }): Promise<number> {
  const { database, tenantId } = params;
  await database.insert(couponCampaigns).values({ tenantId, couponCode: DEMO_CAMPAIGN_CODE, isActive: false }).onConflictDoNothing();
  const [campaign] = await database.select().from(couponCampaigns).where(eq(couponCampaigns.tenantId, tenantId));
  if (!campaign) return 0;
  const rows = Array.from({ length: DEMO_LEAD_COUNT }, (_, index) => {
    const name = DEMO_FIRST_NAMES[index % DEMO_FIRST_NAMES.length] ?? 'Pessoa';
    return {
      tenantId, campaignId: campaign.id, name: `${name} ${DEMO_SURNAME}`, phone: `${DEMO_PHONE_PREFIX}${String(DEMO_LEAD_PHONE_START + index)}`,
      emailKey: `lead${index + 1}@${DEMO_EMAIL_DOMAIN}`, couponCode: campaign.couponCode, createdAt: new Date(Date.now() - index * DAY_MS),
    };
  });
  const inserted = await database.insert(campaignLeads).values(rows).onConflictDoNothing().returning({ id: campaignLeads.id });
  return inserted.length;
}

export async function clearDemoLeads(params: { readonly database: Database; readonly tenantId: string }): Promise<number> {
  const removed = await params.database.delete(campaignLeads)
    .where(and(eq(campaignLeads.tenantId, params.tenantId), like(campaignLeads.phone, `${DEMO_PHONE_PREFIX}%`))).returning({ id: campaignLeads.id });
  return removed.length;
}
