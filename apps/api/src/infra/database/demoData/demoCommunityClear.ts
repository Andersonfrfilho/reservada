// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq, inArray, sql, type SQL } from 'drizzle-orm';

import type { Database } from '../connection';
import { auditEvents } from '../schema';

export type DemoCommunityClearResult = { readonly posts: number; readonly reports: number; readonly images: number };

const toList = (values: readonly string[]): SQL => sql.join(values.map((value) => sql`${value}`), sql`, `);

// Everything the demo guests wrote, archived posts included: posts, their reports and audit trail, the registered photos and the stored bytes.
export async function removeDemoCommunity(params: { readonly database: Database; readonly tenantId: string; readonly accountIds: readonly string[] }): Promise<DemoCommunityClearResult> {
  const { database, tenantId, accountIds } = params;
  if (accountIds.length === 0) return { posts: 0, reports: 0, images: 0 };
  const postRows = await database.execute<{ id: string }>(sql`SELECT id FROM content.posts WHERE company_id = ${tenantId} AND author_account_id IN (${toList(accountIds)})`);
  const postIds = postRows.map((row) => row.id);
  const imageRows = await database.execute<{ storage_key: string }>(sql`SELECT storage_key FROM content.community_images WHERE company_id = ${tenantId} AND account_id IN (${toList(accountIds)})`);
  const reports = postIds.length === 0 ? [] : await database.execute(sql`DELETE FROM content.post_reports WHERE company_id = ${tenantId} AND post_id IN (${toList(postIds)}) RETURNING id`);
  if (postIds.length > 0) {
    await database.delete(auditEvents).where(and(eq(auditEvents.tenantId, tenantId), inArray(auditEvents.targetId, postIds)));
    await database.execute(sql`DELETE FROM content.posts WHERE company_id = ${tenantId} AND id IN (${toList(postIds)})`);
  }
  await database.execute(sql`DELETE FROM content.community_images WHERE company_id = ${tenantId} AND account_id IN (${toList(accountIds)})`);
  if (imageRows.length > 0) await database.execute(sql`DELETE FROM product_images WHERE tenant_id = ${tenantId} AND id::text IN (${toList(imageRows.map((row) => row.storage_key))})`);
  return { posts: postIds.length, reports: reports.length, images: imageRows.length };
}
