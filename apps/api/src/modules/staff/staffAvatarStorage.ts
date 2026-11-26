// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

import type { AvatarStoragePort, PutAvatarParams } from '@adatechnology/user-contracts';
import { users } from '@adatechnology/user-module/schema';
import { eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { productImages } from '@/infra/database/schema';
import { DatabaseTenantMediaStore, type TenantMedia } from '@/modules/media/tenantMedia.store';

export const STAFF_AVATAR_PATH = '/v1/staff/avatars';
// Signed URLs are stable inside one window, so the browser keeps the cached photo between list refreshes.
const URL_WINDOW_SECONDS = 3600;

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

// The photo lives in `product_images` (tenant-scoped) under an opaque id; the user row keeps only that id, never a name or a phone.
export class StaffAvatarStorage implements AvatarStoragePort {
  private readonly mediaStore: DatabaseTenantMediaStore;

  constructor(private readonly database: Database, private readonly secret: string) {
    this.mediaStore = new DatabaseTenantMediaStore(database);
  }

  async put(params: PutAvatarParams): Promise<string> {
    const [owner] = await this.database.select({ companyId: users.companyId }).from(users).where(eq(users.id, params.userId));
    const saved = await this.mediaStore.save({ tenantId: owner?.companyId ?? '', bytes: params.body });
    return saved.id;
  }

  async sign(key: string): Promise<string> {
    const expires = (Math.floor(Date.now() / 1000 / URL_WINDOW_SECONDS) + 2) * URL_WINDOW_SECONDS;
    return `${STAFF_AVATAR_PATH}/${key}?expires=${expires}&signature=${this.signatureOf(key, expires)}`;
  }

  async remove(key: string): Promise<void> {
    const tenantId = await this.tenantOf(key);
    if (tenantId) await this.mediaStore.remove({ tenantId, mediaId: key });
  }

  async read(params: { readonly key: string; readonly expires: number; readonly signature: string }): Promise<TenantMedia | undefined> {
    if (params.expires * 1000 < Date.now()) return undefined;
    if (!timingSafeEqual(digest(params.signature), digest(this.signatureOf(params.key, params.expires)))) return undefined;
    const tenantId = await this.tenantOf(params.key);
    return tenantId ? this.mediaStore.find({ tenantId, mediaId: params.key }) : undefined;
  }

  private signatureOf(key: string, expires: number): string {
    return createHmac('sha256', this.secret).update(`staff-avatar:${key}:${expires}`).digest('hex');
  }

  private async tenantOf(key: string): Promise<string | undefined> {
    const [row] = await this.database.select({ tenantId: productImages.tenantId }).from(productImages).where(eq(productImages.id, key));
    return row?.tenantId;
  }
}
