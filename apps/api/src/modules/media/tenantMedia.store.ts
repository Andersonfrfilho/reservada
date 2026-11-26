// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { productImages } from '@/infra/database/schema';
import { MAXIMUM_PHOTO_BYTES, PhotoTooLargeError, PhotoTypeNotAllowedError, detectImageMime } from '@/modules/catalog/productImages';

export type TenantMedia = { readonly bytes: Buffer; readonly mime: string };

export type SaveTenantMediaParams = { readonly tenantId: string; readonly bytes: Uint8Array };
export type TenantMediaLookup = { readonly tenantId: string; readonly mediaId: string };

// Port: where a company's brand and photos live. Swapping the bytea table for object storage only changes the adapter.
export interface TenantMediaStore {
  save(params: SaveTenantMediaParams): Promise<{ readonly id: string }>;
  find(params: TenantMediaLookup): Promise<TenantMedia | undefined>;
  remove(params: TenantMediaLookup): Promise<void>;
}

// Adapter over the same table as the catalog photos; every read is scoped by tenant, so another company's id is a 404.
export class DatabaseTenantMediaStore implements TenantMediaStore {
  constructor(private readonly database: Database) {}

  async save(params: SaveTenantMediaParams): Promise<{ readonly id: string }> {
    if (params.bytes.byteLength > MAXIMUM_PHOTO_BYTES) throw new PhotoTooLargeError();
    const mime = detectImageMime(params.bytes);
    if (!mime) throw new PhotoTypeNotAllowedError();
    const [row] = await this.database.insert(productImages)
      .values({ tenantId: params.tenantId, mime, bytes: Buffer.from(params.bytes) }).returning({ id: productImages.id });
    return { id: row?.id ?? '' };
  }

  async find(params: TenantMediaLookup): Promise<TenantMedia | undefined> {
    const [row] = await this.database.select({ bytes: productImages.bytes, mime: productImages.mime }).from(productImages)
      .where(and(eq(productImages.id, params.mediaId), eq(productImages.tenantId, params.tenantId)));
    return row;
  }

  async remove(params: TenantMediaLookup): Promise<void> {
    await this.database.delete(productImages).where(and(eq(productImages.id, params.mediaId), eq(productImages.tenantId, params.tenantId)));
  }
}
