// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { sql } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { getObjectStorage } from '@/infra/storage/createObjectStorage';
import type { ObjectStorage } from '@/infra/storage/objectStorage.port';
import { createLogger } from '@/shared/logging/logger';

import { COMMUNITY_IMAGE_UPLOAD_GRACE_MILLISECONDS, UNREFERENCED_POST_STATUSES } from './communityImagePurge.constant';

export interface CommunityImagePurger {
  purgeUnreferencedImages(params: { readonly companyId: string; readonly accountId: string }): Promise<number>;
}

const logger = createLogger('content-community-purge');

const toStatusList = sql.join(UNREFERENCED_POST_STATUSES.map((status) => sql`${status}`), sql`, `);

// Guest photos are a `product_images` row plus an object in the bucket; the object goes after the rows are gone. Only photos of this author that no live post
// body, cover or open revision mentions are removed; the grace keeps a photo uploaded for a post not saved yet.
export class CommunityImagePurgeService implements CommunityImagePurger {
  constructor(
    private readonly database: Database,
    private readonly now: () => Date = () => new Date(),
    private readonly storage: ObjectStorage = getObjectStorage(),
  ) {}

  async purgeUnreferencedImages(params: { readonly companyId: string; readonly accountId: string }): Promise<number> {
    const uploadedBefore = new Date(this.now().getTime() - COMMUNITY_IMAGE_UPLOAD_GRACE_MILLISECONDS).toISOString();
    const rows = await this.database.execute<{ kind: string; value: string }>(sql`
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
        RETURNING stored.object_key
      ), removed_images AS (
        DELETE FROM content.community_images image USING orphans
        WHERE image.id = orphans.id AND image.company_id = ${params.companyId}
        RETURNING image.id
      )
      SELECT 'image' AS kind, id::text AS value FROM removed_images
      UNION ALL SELECT 'object', object_key FROM removed_bytes WHERE object_key IS NOT NULL`);
    await this.deleteObjects(rows.filter((row) => row.kind === 'object').map((row) => row.value));
    return rows.filter((row) => row.kind === 'image').length;
  }

  private async deleteObjects(keys: readonly string[]): Promise<void> {
    const results = await Promise.allSettled(keys.map((key) => this.storage.delete(key)));
    results.forEach((result, index) => {
      if (result.status === 'rejected') logger.warn('community photo object delete failed', { objectKey: keys[index] });
    });
  }
}
