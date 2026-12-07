// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Legacy: the coupon campaign now lives in the coupon-module (schema "coupons"); migration 0031 copied these rows. Kept (never dropped) for the customer tag of old campaigns and as a safety copy.
import { sql } from 'drizzle-orm';
import { boolean, check, date, index, integer, pgTable, text, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';

import { tenants } from './tenants';

// The coupon campaign of a company (one per company): what the site banner offers and what the booking accepts.
export const couponCampaigns = pgTable(
  'coupon_campaigns',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
    title: varchar('title', { length: 120 }).notNull().default(''),
    text: text('text').notNull().default(''),
    discountPercent: integer('discount_percent').notNull().default(10),
    validFrom: date('valid_from', { mode: 'string' }),
    validTo: date('valid_to', { mode: 'string' }),
    couponCode: varchar('coupon_code', { length: 24 }).notNull(),
    isActive: boolean('is_active').notNull().default(false),
    // On: the discount applies to a booking inside the window without the coupon; off: the site advertises it and the coupon is required.
    isAutomatic: boolean('is_automatic').notNull().default(false),
    terms: text('terms').notNull().default(''),
    // Tag the customer-module customer receives when a lead is captured.
    leadTag: varchar('lead_tag', { length: 30 }).notNull().default('cupom-inauguracao'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('coupon_campaigns_tenant_unique').on(table.tenantId),
    uniqueIndex('coupon_campaigns_tenant_code_unique').on(table.tenantId, table.couponCode),
    check('coupon_campaigns_discount_check', sql`${table.discountPercent} BETWEEN 1 AND 100`),
  ],
);

// People who asked for the coupon on the site. `phone` is the canonical digits form (dedupe key), `emailKey` the lower-cased address.
export const campaignLeads = pgTable(
  'campaign_leads',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
    campaignId: uuid('campaign_id').notNull().references(() => couponCampaigns.id, { onDelete: 'cascade' }),
    // customer-module customer (schema customer, no FK across schemas).
    customerId: uuid('customer_id'),
    name: varchar('name', { length: 120 }),
    phone: varchar('phone', { length: 20 }).notNull(),
    emailKey: varchar('email_key', { length: 200 }).notNull(),
    couponCode: varchar('coupon_code', { length: 24 }).notNull(),
    consentedAt: timestamp('consented_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('campaign_leads_campaign_phone_unique').on(table.campaignId, table.phone),
    uniqueIndex('campaign_leads_campaign_email_unique').on(table.campaignId, table.emailKey),
    index('campaign_leads_tenant_created_idx').on(table.tenantId, table.createdAt),
  ],
);

// Reservada-only settings of an automatic offer (the coupon module owns the campaign itself, `campaign_id` is its opaque id).
export const campaignOfferSettings = pgTable(
  'campaign_offer_settings',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
    campaignId: uuid('campaign_id').notNull(),
    // Off: a typed coupon competes with the offer (the bigger discount wins); on: both apply, the coupon over the price after the offer.
    stacksWithCoupon: boolean('stacks_with_coupon').notNull().default(false),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('campaign_offer_settings_tenant_campaign_unique').on(table.tenantId, table.campaignId)],
);
