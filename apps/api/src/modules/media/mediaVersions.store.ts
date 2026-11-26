// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq, inArray, max } from 'drizzle-orm';

import type { Database, DatabaseExecutor } from '@/infra/database/connection';
import { mediaVersions, type MediaVersionRow } from '@/infra/database/schema';

import type { ImageEdit } from './imageEdit.schema';

export type FocalPoint = { readonly x: number; readonly y: number };
export type MediaVersion = {
  readonly assetId: string;
  readonly mediaId: string;
  readonly versionNumber: number;
  readonly isOriginal: boolean;
  readonly altText: string;
  readonly focalPoint: FocalPoint;
  readonly edit: ImageEdit | undefined;
};

export type AddVersionParams = {
  readonly tenantId: string;
  readonly assetId: string;
  readonly mediaId: string;
  readonly edit: ImageEdit;
  readonly executor: DatabaseExecutor;
};
type AssetParams = { readonly tenantId: string; readonly assetId: string; readonly executor?: DatabaseExecutor };

// Port: where photo versions are recorded. The bytes stay in the tenant media store; this only links and describes them.
export interface MediaVersionsStore {
  currentByAsset(params: { readonly tenantId: string; readonly assetIds: readonly string[] }): Promise<Map<string, MediaVersion & { readonly versionCount: number }>>;
  addVersion(params: AddVersionParams): Promise<MediaVersion>;
  revertToOriginal(params: AssetParams): Promise<MediaVersion | undefined>;
  // Removes every version row of the asset and returns the media ids whose bytes are no longer referenced.
  removeAsset(params: AssetParams): Promise<readonly string[]>;
}

function toVersion(row: MediaVersionRow): MediaVersion {
  return {
    assetId: row.assetId, mediaId: row.mediaId, versionNumber: row.versionNumber, isOriginal: row.isOriginal, altText: row.altText,
    focalPoint: { x: row.focalX, y: row.focalY }, edit: (row.edit ?? undefined) as ImageEdit | undefined,
  };
}

export class DatabaseMediaVersionsStore implements MediaVersionsStore {
  constructor(private readonly database: Database) {}

  async currentByAsset(params: { readonly tenantId: string; readonly assetIds: readonly string[] }): Promise<Map<string, MediaVersion & { readonly versionCount: number }>> {
    if (params.assetIds.length === 0) return new Map();
    const rows = await this.database.select().from(mediaVersions)
      .where(and(eq(mediaVersions.tenantId, params.tenantId), inArray(mediaVersions.assetId, [...params.assetIds])));
    const counts = new Map<string, number>();
    for (const row of rows) counts.set(row.assetId, (counts.get(row.assetId) ?? 0) + 1);
    return new Map(rows.filter((row) => row.isCurrent).map((row) => [row.assetId, { ...toVersion(row), versionCount: counts.get(row.assetId) ?? 1 }]));
  }

  async addVersion(params: AddVersionParams): Promise<MediaVersion> {
    const { executor, tenantId, assetId, edit } = params;
    const scope = and(eq(mediaVersions.tenantId, tenantId), eq(mediaVersions.assetId, assetId));
    const [latest] = await executor.select({ value: max(mediaVersions.versionNumber) }).from(mediaVersions).where(scope);
    let nextNumber = (latest?.value ?? 0) + 1;
    if (latest?.value == null) {
      await executor.insert(mediaVersions).values({ tenantId, assetId, mediaId: assetId, versionNumber: 1, isOriginal: true });
      nextNumber = 2;
    }
    await executor.update(mediaVersions).set({ isCurrent: false }).where(scope);
    const [row] = await executor.insert(mediaVersions).values({
      tenantId, assetId, mediaId: params.mediaId, versionNumber: nextNumber, isCurrent: true,
      altText: edit.altText, focalX: edit.focalPoint.x, focalY: edit.focalPoint.y, edit,
    }).returning();
    return toVersion(row as MediaVersionRow);
  }

  async revertToOriginal(params: AssetParams): Promise<MediaVersion | undefined> {
    const executor = params.executor ?? this.database;
    const scope = and(eq(mediaVersions.tenantId, params.tenantId), eq(mediaVersions.assetId, params.assetId));
    const [original] = await executor.select().from(mediaVersions).where(and(scope, eq(mediaVersions.isOriginal, true)));
    if (!original) return undefined;
    await executor.update(mediaVersions).set({ isCurrent: false }).where(scope);
    const [row] = await executor.update(mediaVersions).set({ isCurrent: true }).where(and(scope, eq(mediaVersions.id, original.id))).returning();
    return toVersion(row as MediaVersionRow);
  }

  async removeAsset(params: AssetParams): Promise<readonly string[]> {
    const executor = params.executor ?? this.database;
    const rows = await executor.delete(mediaVersions)
      .where(and(eq(mediaVersions.tenantId, params.tenantId), eq(mediaVersions.assetId, params.assetId))).returning({ mediaId: mediaVersions.mediaId });
    return rows.map((row) => row.mediaId);
  }
}
