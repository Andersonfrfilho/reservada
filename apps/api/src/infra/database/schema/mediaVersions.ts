// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { sql } from 'drizzle-orm';
import { boolean, index, integer, jsonb, pgTable, real, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';

import { productImages } from './catalog';
import { tenants } from './tenants';

// Edited versions of a company photo. `assetId` is the id the site lists keep (the original upload); each row points at the
// bytes of one version in product_images, so the original is never touched. A photo without rows is simply unedited.
export const mediaVersions = pgTable(
  'media_versions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
    assetId: uuid('asset_id').notNull(),
    mediaId: uuid('media_id').notNull().references(() => productImages.id),
    versionNumber: integer('version_number').notNull(),
    isOriginal: boolean('is_original').notNull().default(false),
    isCurrent: boolean('is_current').notNull().default(false),
    altText: varchar('alt_text', { length: 300 }).notNull().default(''),
    focalX: real('focal_x').notNull().default(0.5),
    focalY: real('focal_y').notNull().default(0.5),
    // Editor metadata (crop, rotation, flips, adjustments) so the version can be reopened from the original.
    edit: jsonb('edit'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('media_versions_asset_number_idx').on(table.tenantId, table.assetId, table.versionNumber),
    uniqueIndex('media_versions_current_idx').on(table.tenantId, table.assetId).where(sql`${table.isCurrent}`),
    index('media_versions_media_idx').on(table.mediaId),
  ],
);

export type MediaVersionRow = typeof mediaVersions.$inferSelect;
