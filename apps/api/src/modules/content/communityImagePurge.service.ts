// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { sql } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';

import { COMMUNITY_IMAGE_UPLOAD_GRACE_MILLISECONDS, UNREFERENCED_POST_STATUSES } from './communityImagePurge.constant';

export interface CommunityImagePurger {
  purgeUnreferencedImages(params: { readonly companyId: string; readonly accountId: string }): Promise<number>;
}

const toStatusList = sql.join(UNREFERENCED_POST_STATUSES.map((status) => sql`${status}`), sql`, `);

// Guest photos are bytes in `product_images` (accepted gap, design.md §6). Only photos of this author that no live post
// body, cover or open revision mentions are removed; the grace keeps a photo uploaded for a post not saved yet.
export class CommunityImagePurgeService implements CommunityImagePurger {
  constructor(private readonly database: Database, private readonly now: () => Date = () => new Date()) {}

  async purgeUnreferencedImages(params: { readonly companyId: string; readonly accountId: string }): Promise<number> {
    const uploadedBefore = new Date(this.now().getTime() - COMMUNITY_IMAGE_UPLOAD_GRACE_MILLISECONDS).toISOString();
    const removed = await this.database.execute<{ id: string }>(sql`
      WITH orphans AS (
        SELECT image.id, image.storage_key FROM content.community_images image
        WHERE image.company_id = ${params.companyId} AND image.account_id = ${params.accountId} AND image.created_at < ${uploadedBefore}::timestamptz
          AND NOT EXISTS (
            SELECT 1 FROM content.posts post
            WHERE post.company_id = ${params.companyId} AND post.status NOT IN (${toStatusList})
              AND (strpos(post.body, image.storage_key) > 0
                OR strpos(coalesce(post.cover_image_url, ''), image.storage_key) > 0
                OR strpos(coalesce(post.pending_revision::text, ''), image.storage_key) > 0)
          )
      ), removed_bytes AS (
        DELETE FROM product_images stored USING orphans
        WHERE stored.tenant_id = ${params.companyId} AND stored.id::text = orphans.storage_key
        RETURNING stored.id
      )
      DELETE FROM content.community_images image USING orphans
      WHERE image.id = orphans.id AND image.company_id = ${params.companyId}
      RETURNING image.id`);
    return removed.length;
  }
}
