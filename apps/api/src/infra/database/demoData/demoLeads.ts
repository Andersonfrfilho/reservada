// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { CODE_MODE, DISCOUNT_KIND, FIELD_REQUIREMENT, createCampaignSchema } from '@adatechnology/coupon-contracts';
import { createDrizzleCouponPersistence, leads as couponLeads } from '@adatechnology/coupon-module';
import { and, eq, like } from 'drizzle-orm';

import { LEAD_CONSENT_TEXT } from '@/modules/campaigns/campaign.constant';
import { createBareCouponModule } from '@/modules/campaigns/couponsModule';

import { couponDatabase, type Database } from '../connection';
import { DEMO_EMAIL_DOMAIN, DEMO_FIRST_NAMES, DEMO_PHONE_PREFIX, DEMO_SURNAME } from './demoData.constant';

const DEMO_LEAD_COUNT = 8;
const DEMO_LEAD_PHONE_START = 101;
const DEMO_CAMPAIGN_CODE = 'DEMO20';
const DEMO_CAMPAIGN_NAME = 'Campanha de demonstração';
const DEMO_DISCOUNT_PERCENT = 20;
const DAY_MS = 86_400_000;

// People who "asked for the coupon" so the Campanhas list has something to show. The contacts go through the module (`captureLead`), so they
// look like real ones; the campaign is created OFF when the company has none (it is switched on only while they are captured) and stays after `demo-clear`.
export async function seedDemoLeads(params: { readonly database: Database; readonly tenantId: string }): Promise<number> {
  const { database, tenantId } = params;
  const coupons = createBareCouponModule(database);
  const existing = await coupons.useCases.listCampaigns.execute({ companyId: tenantId, page: 1, pageSize: 1, sort: 'createdAt', order: 'asc' });
  const campaign = existing.data[0] ?? await coupons.useCases.createCampaign.execute({
    companyId: tenantId,
    input: createCampaignSchema.parse({
      name: DEMO_CAMPAIGN_NAME, isActive: false, codeMode: CODE_MODE.FIXED, fixedCode: DEMO_CAMPAIGN_CODE,
      discount: { kind: DISCOUNT_KIND.PERCENT, value: DEMO_DISCOUNT_PERCENT },
      leadCapture: { enabled: true, fields: { name: FIELD_REQUIREMENT.OPTIONAL, phone: FIELD_REQUIREMENT.REQUIRED, email: FIELD_REQUIREMENT.REQUIRED }, consentText: LEAD_CONSENT_TEXT },
    }),
  });
  if (!campaign.leadCapture.enabled) return 0;
  const wasActive = campaign.isActive;
  if (!wasActive) await coupons.useCases.updateCampaign.execute({ companyId: tenantId, id: campaign.id, input: { isActive: true } });
  const persistence = createDrizzleCouponPersistence(couponDatabase);
  let created = 0;
  try {
    for (let index = 0; index < DEMO_LEAD_COUNT; index += 1) {
      const name = DEMO_FIRST_NAMES[index % DEMO_FIRST_NAMES.length] ?? 'Pessoa';
      // eslint-disable-next-line no-await-in-loop -- one campaign row is locked per capture, so they run in turn
      const result = await coupons.useCases.captureLead.execute({
        companyId: tenantId, campaignId: campaign.id,
        input: { name: `${name} ${DEMO_SURNAME}`, phone: `${DEMO_PHONE_PREFIX}${String(DEMO_LEAD_PHONE_START + index)}`, email: `lead${index + 1}@${DEMO_EMAIL_DOMAIN}`, consent: true },
      });
      if (!result.isNew) continue;
      created += 1;
      // eslint-disable-next-line no-await-in-loop -- spreads the sign-ups over the last days
      await persistence.leads.update({ companyId: tenantId, id: result.leadId, values: { createdAt: new Date(Date.now() - index * DAY_MS) } });
    }
  } finally {
    if (!wasActive) await coupons.useCases.updateCampaign.execute({ companyId: tenantId, id: campaign.id, input: { isActive: false } });
  }
  return created;
}

// The module only anonymises a contact; the demo ones are removed outright (found by the fictional phone prefix, like the rest of the demo data).
export async function clearDemoLeads(params: { readonly database: Database; readonly tenantId: string }): Promise<number> {
  const removed = await params.database.delete(couponLeads)
    .where(and(eq(couponLeads.companyId, params.tenantId), like(couponLeads.phone, `${DEMO_PHONE_PREFIX}%`))).returning({ id: couponLeads.id });
  return removed.length;
}
