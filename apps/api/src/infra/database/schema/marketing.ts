// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { index, integer, pgTable, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';

// Where a visit or a conversation came from: only identifiers the ad platforms put in the link or in the click-to-WhatsApp referral, nothing about the person.
export const marketingAttributions = pgTable(
  'marketing_attributions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull(),
    // Short code (unambiguous alphabet) the site writes at the end of the WhatsApp text.
    code: varchar('code', { length: 8 }).notNull(),
    // `site` (URL parameters) or `meta_ctwa` (Meta click-to-WhatsApp referral).
    kind: varchar('kind', { length: 16 }).notNull().default('site'),
    utmSource: varchar('utm_source', { length: 200 }),
    utmMedium: varchar('utm_medium', { length: 200 }),
    utmCampaign: varchar('utm_campaign', { length: 200 }),
    utmTerm: varchar('utm_term', { length: 200 }),
    utmContent: varchar('utm_content', { length: 200 }),
    gclid: varchar('gclid', { length: 200 }),
    gbraid: varchar('gbraid', { length: 200 }),
    wbraid: varchar('wbraid', { length: 200 }),
    fbclid: varchar('fbclid', { length: 200 }),
    landingPath: varchar('landing_path', { length: 200 }),
    ctwaClid: varchar('ctwa_clid', { length: 300 }),
    referralSourceId: varchar('referral_source_id', { length: 100 }),
    referralSourceType: varchar('referral_source_type', { length: 40 }),
    referralSourceUrl: varchar('referral_source_url', { length: 500 }),
    referralHeadline: varchar('referral_headline', { length: 200 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('marketing_attributions_code').on(table.tenantId, table.code)],
);

// Which attribution a WhatsApp conversation (by canonical phone digits) arrived with; the latest link in 30 days tags the reservations and orders made for that phone.
export const whatsappConversationAttributions = pgTable(
  'whatsapp_conversation_attributions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull(),
    sessionId: uuid('session_id'),
    phone: varchar('phone', { length: 32 }).notNull(),
    attributionId: uuid('attribution_id').notNull().references(() => marketingAttributions.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('whatsapp_conversation_attributions_pair').on(table.tenantId, table.phone, table.attributionId),
    index('whatsapp_conversation_attributions_phone').on(table.tenantId, table.phone, table.createdAt),
  ],
);

// Server-side conversions for Meta (Conversions API): durable, one per event id, no personal data in the row (the entity is read at send time).
export const marketingConversionJobs = pgTable(
  'marketing_conversion_jobs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull(),
    eventId: varchar('event_id', { length: 64 }).notNull(),
    eventName: varchar('event_name', { length: 40 }).notNull(),
    entityKind: varchar('entity_kind', { length: 20 }).notNull(),
    entityId: uuid('entity_id').notNull(),
    // Meta's own cookies (_fbp/_fbc): pseudonymous ids that Meta set after the visitor accepted ads cookies.
    metaBrowserId: varchar('meta_browser_id', { length: 200 }),
    metaClickId: varchar('meta_click_id', { length: 200 }),
    eventTime: timestamp('event_time', { withTimezone: true }).notNull().defaultNow(),
    status: varchar('status', { length: 16 }).notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }).notNull().defaultNow(),
    takenUntil: timestamp('taken_until', { withTimezone: true }),
    lastError: varchar('last_error', { length: 40 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('marketing_conversion_jobs_event').on(table.tenantId, table.eventId),
    index('marketing_conversion_jobs_due').on(table.status, table.nextAttemptAt),
  ],
);
