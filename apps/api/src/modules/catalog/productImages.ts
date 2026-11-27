// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { productImages } from '@/infra/database/schema';
import { DomainError } from '@/shared/errors/AppError';
import { ERROR_CODES } from '@/shared/errors/codes';

export const MAXIMUM_PHOTO_BYTES = 2 * 1024 * 1024;
export const PRODUCT_IMAGE_PATH = '/v1/public/product-images';

export class PhotoTooLargeError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.PHOTO_TOO_LARGE, message: 'A foto pode ter no máximo 2 MB', status: 413 });
  }
}

export class PhotoTypeNotAllowedError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.PHOTO_TYPE_NOT_ALLOWED, message: 'Use uma foto JPEG, PNG ou WebP', status: 415 });
  }
}

export function detectImageMime(bytes: Uint8Array): string | undefined {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
  // Each tag is decoded on its own: the 4 size bytes between them are binary and can break a UTF-8 decode of the whole header.
  const decoder = new TextDecoder();
  if (decoder.decode(bytes.slice(0, 4)) === 'RIFF' && decoder.decode(bytes.slice(8, 12)) === 'WEBP') return 'image/webp';
  return undefined;
}

// Product photos without a bucket: bytes in Postgres, the catalog product keeps only the public URL (`imageUrl`).
// Swapping for the catalog image port (object storage) later only changes this file.
export class ProductImagesStore {
  constructor(private readonly database: Database) {}

  async save(params: { readonly tenantId: string; readonly bytes: Uint8Array }): Promise<{ url: string; key: string }> {
    if (params.bytes.byteLength > MAXIMUM_PHOTO_BYTES) throw new PhotoTooLargeError();
    const mime = detectImageMime(params.bytes);
    if (!mime) throw new PhotoTypeNotAllowedError();
    const [row] = await this.database.insert(productImages)
      .values({ tenantId: params.tenantId, mime, bytes: Buffer.from(params.bytes) }).returning({ id: productImages.id });
    const key = row?.id ?? '';
    return { url: `${PRODUCT_IMAGE_PATH}/${key}`, key };
  }

  async find(imageId: string): Promise<{ bytes: Buffer; mime: string } | undefined> {
    const [row] = await this.database.select({ bytes: productImages.bytes, mime: productImages.mime }).from(productImages)
      .where(and(eq(productImages.id, imageId)));
    return row;
  }
}
