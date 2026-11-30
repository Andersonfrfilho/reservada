// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';

import type { ObjectStorage, PutObjectParams } from './objectStorage.port';

// Development adapter: one file per key under a directory outside the repository; never selected in production.
export class LocalDirectoryObjectStorage implements ObjectStorage {
  private readonly root: string;

  constructor(directory: string) {
    this.root = resolve(directory);
  }

  async put(params: PutObjectParams): Promise<void> {
    const path = this.pathOf(params.key);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, params.bytes);
  }

  async get(key: string): Promise<Buffer | undefined> {
    return readFile(this.pathOf(key)).catch(() => undefined);
  }

  async delete(key: string): Promise<void> {
    await rm(this.pathOf(key), { force: true });
  }

  describe(): string {
    return `local directory ${this.root}`;
  }

  private pathOf(key: string): string {
    const path = resolve(join(this.root, key));
    if (!path.startsWith(this.root + sep)) throw new Error('Object key escapes the storage directory');
    return path;
  }
}
