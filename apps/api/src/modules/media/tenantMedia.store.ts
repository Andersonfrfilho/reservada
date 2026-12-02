// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { Database, DatabaseExecutor } from '@/infra/database/connection';
import { getObjectStorage } from '@/infra/storage/createObjectStorage';
import type { ObjectStorage } from '@/infra/storage/objectStorage.port';
import { MAXIMUM_PHOTO_BYTES, PhotoTooLargeError, PhotoTypeNotAllowedError, detectImageMime } from '@/modules/catalog/productImages';
import { DomainError } from '@/shared/errors/AppError';
import { ERROR_CODES } from '@/shared/errors/codes';

import { classifyAmbientAudio } from './ambientAudio';
import { MAXIMUM_IMAGE_PIXELS, MAXIMUM_IMAGE_SIDE, isWithinImageLimits, readImageDimensions } from './imageDimensions';
import { deleteProductImage, insertProductImage, readProductImage } from './productImageRows';
import { MAXIMUM_BRAND_ELEMENTS, sanitizeSvg } from './svgSafety';

export const SVG_MIME = 'image/svg+xml';
export const MAXIMUM_VECTOR_BYTES = 256 * 1024;

export class BrandImageNotAllowedError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.BRAND_IMAGE_NOT_ALLOWED, message: 'Use PNG, WebP, JPEG ou um SVG simples (sem scripts, links ou fontes externas)', status: 415 });
  }
}

export class ImageDimensionsNotAllowedError extends DomainError {
  constructor() {
    super({
      code: ERROR_CODES.IMAGE_DIMENSIONS_NOT_ALLOWED, status: 413,
      message: `A imagem pode ter no máximo ${MAXIMUM_IMAGE_SIDE} × ${MAXIMUM_IMAGE_SIDE} pixels (${Math.round(MAXIMUM_IMAGE_PIXELS / 100_000) / 10} megapixels)`,
    });
  }
}

export type TenantMedia = { readonly bytes: Buffer; readonly mime: string };

export type SaveTenantMediaParams = { readonly tenantId: string; readonly bytes: Uint8Array; readonly allowVector?: boolean; readonly isAudio?: boolean; readonly executor?: DatabaseExecutor };
export type TenantMediaLookup = { readonly tenantId: string; readonly mediaId: string; readonly executor?: DatabaseExecutor };

// Port: where a company's brand and photos live; the adapter below keeps the file in the object storage and the reference in Postgres.
export interface TenantMediaStore {
  save(params: SaveTenantMediaParams): Promise<{ readonly id: string }>;
  find(params: TenantMediaLookup): Promise<TenantMedia | undefined>;
  remove(params: TenantMediaLookup): Promise<void>;
}

// Adapter over the same table as the catalog photos; every read is scoped by tenant, so another company's id is a 404.
export class DatabaseTenantMediaStore implements TenantMediaStore {
  constructor(private readonly database: Database, private readonly storage: ObjectStorage = getObjectStorage()) {}

  async save(params: SaveTenantMediaParams): Promise<{ readonly id: string }> {
    const { mime, bytes } = classifyTenantMedia(params);
    const id = await insertProductImage({ executor: params.executor ?? this.database, storage: this.storage, tenantId: params.tenantId, mime, bytes });
    return { id };
  }

  async find(params: TenantMediaLookup): Promise<TenantMedia | undefined> {
    return readProductImage({ database: this.database, storage: this.storage, imageId: params.mediaId, tenantId: params.tenantId });
  }

  async remove(params: TenantMediaLookup): Promise<void> {
    await deleteProductImage({ executor: params.executor ?? this.database, storage: this.storage, imageId: params.mediaId, tenantId: params.tenantId });
  }
}

// The type comes from the bytes, never from the filename or the declared content type; audio only when the caller asks for it (it then accepts nothing else); SVG only when the caller allows it and it passes the allowlist.
export function classifyTenantMedia(params: Pick<SaveTenantMediaParams, 'bytes' | 'allowVector' | 'isAudio'>): { readonly mime: string; readonly bytes: Uint8Array } {
  if (params.isAudio) return classifyAmbientAudio(params.bytes);
  const raster = detectImageMime(params.bytes);
  if (raster) {
    if (params.bytes.byteLength > MAXIMUM_PHOTO_BYTES) throw new PhotoTooLargeError();
    const dimensions = readImageDimensions({ mime: raster, bytes: params.bytes });
    if (!dimensions) throw new PhotoTypeNotAllowedError();
    if (!isWithinImageLimits(dimensions)) throw new ImageDimensionsNotAllowedError();
    return { mime: raster, bytes: params.bytes };
  }
  if (!params.allowVector) throw new PhotoTypeNotAllowedError();
  if (params.bytes.byteLength > MAXIMUM_VECTOR_BYTES) throw new PhotoTooLargeError();
  const safe = sanitizeSvg(params.bytes, { maximumElements: MAXIMUM_BRAND_ELEMENTS });
  if (!safe) throw new BrandImageNotAllowedError();
  return { mime: SVG_MIME, bytes: safe };
}
