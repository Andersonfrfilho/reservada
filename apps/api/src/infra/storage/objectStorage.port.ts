// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export type PutObjectParams = { readonly key: string; readonly bytes: Uint8Array; readonly contentType: string };

// Port: where every stored file lives (private bucket in production). The database keeps only the reference (key, mime, size, sha256).
export interface ObjectStorage {
  put(params: PutObjectParams): Promise<void>;
  get(key: string): Promise<Buffer | undefined>;
  delete(key: string): Promise<void>;
  // Where it writes, without credentials: shown by the migration command before it copies anything.
  describe(): string;
}
