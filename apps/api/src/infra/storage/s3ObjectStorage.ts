// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { S3Client } from 'bun';

import type { ObjectStorage, PutObjectParams } from './objectStorage.port';

export type S3ObjectStorageOptions = {
  readonly bucket: string;
  readonly endpoint: string;
  readonly region: string;
  readonly accessKeyId: string;
  readonly secretAccessKey: string;
};

// Railway buckets only answer virtual-hosted-style URLs; other S3-compatible endpoints keep the default path style.
export function isVirtualHostedEndpoint(endpoint: string): boolean {
  return new URL(endpoint).hostname.endsWith('.railway.app');
}

// Production adapter over Bun's built-in S3 client (private bucket, no extra dependency).
export class S3ObjectStorage implements ObjectStorage {
  private readonly client: S3Client;

  constructor(private readonly options: S3ObjectStorageOptions) {
    this.client = new S3Client({ ...options, virtualHostedStyle: isVirtualHostedEndpoint(options.endpoint) });
  }

  async put(params: PutObjectParams): Promise<void> {
    await this.client.write(params.key, params.bytes, { type: params.contentType });
  }

  async get(key: string): Promise<Buffer | undefined> {
    const file = this.client.file(key);
    if (!(await file.exists())) return undefined;
    return Buffer.from(await file.arrayBuffer());
  }

  async delete(key: string): Promise<void> {
    await this.client.delete(key);
  }

  describe(): string {
    return `bucket ${this.options.bucket} @ ${new URL(this.options.endpoint).hostname}`;
  }
}
