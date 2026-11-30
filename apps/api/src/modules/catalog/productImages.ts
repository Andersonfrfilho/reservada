// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { Database } from '@/infra/database/connection';
import { getObjectStorage } from '@/infra/storage/createObjectStorage';
import type { ObjectStorage } from '@/infra/storage/objectStorage.port';
import { insertProductImage, readProductImage } from '@/modules/media/productImageRows';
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

// Product photos: the file lives in the object storage, the catalog product keeps only the public URL (`imageUrl`).
export class ProductImagesStore {
  constructor(private readonly database: Database, private readonly storage: ObjectStorage = getObjectStorage()) {}

  async save(params: { readonly tenantId: string; readonly bytes: Uint8Array }): Promise<{ url: string; key: string }> {
    if (params.bytes.byteLength > MAXIMUM_PHOTO_BYTES) throw new PhotoTooLargeError();
    const mime = detectImageMime(params.bytes);
    if (!mime) throw new PhotoTypeNotAllowedError();
    const key = await insertProductImage({ executor: this.database, storage: this.storage, tenantId: params.tenantId, mime, bytes: params.bytes });
    return { url: `${PRODUCT_IMAGE_PATH}/${key}`, key };
  }

  async find(imageId: string): Promise<{ bytes: Buffer; mime: string } | undefined> {
    return readProductImage({ database: this.database, storage: this.storage, imageId });
  }
}
