// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { TenantMedia } from '@/modules/media/tenantMedia.store';

export const FAVICON_CACHE_TTL_MS = 60_000;

type Entry = { readonly loadedAt: number; readonly value: TenantMedia | undefined };

// In-memory copy of the company's favicon (including "has none"): every tab asks for it, and the bytes live in the database.
// Local to this process; the TTL bounds how long another instance can keep serving an old icon.
export class TenantFaviconCache {
  private entry: Entry | undefined;
  private generation = 0;

  constructor(private readonly load: () => Promise<TenantMedia | undefined>, private readonly now: () => number = Date.now) {}

  async get(): Promise<TenantMedia | undefined> {
    if (this.entry && this.now() - this.entry.loadedAt < FAVICON_CACHE_TTL_MS) return this.entry.value;
    const generation = this.generation;
    const value = await this.load();
    // An invalidation that happened while loading means this value may already be stale: use it once, do not keep it.
    if (generation === this.generation) this.entry = { loadedAt: this.now(), value };
    return value;
  }

  invalidate(): void {
    this.generation += 1;
    this.entry = undefined;
  }
}
