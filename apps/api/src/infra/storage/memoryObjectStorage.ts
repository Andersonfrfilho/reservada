// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ObjectStorage, PutObjectParams } from './objectStorage.port';

// Test adapter: objects live in this process only.
export class MemoryObjectStorage implements ObjectStorage {
  private readonly objects = new Map<string, Buffer>();

  async put(params: PutObjectParams): Promise<void> {
    this.objects.set(params.key, Buffer.from(params.bytes));
  }

  async get(key: string): Promise<Buffer | undefined> {
    return this.objects.get(key);
  }

  async delete(key: string): Promise<void> {
    this.objects.delete(key);
  }

  describe(): string {
    return 'memory (this process only)';
  }
}
