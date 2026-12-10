// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { guestAccounts } from '@/infra/database/schema';
import type { TenantMedia, TenantMediaStore } from '@/modules/media/tenantMedia.store';
import { AUDIT_ACTION, AUDIT_ACTOR, recordAudit } from '@/modules/staff/shared/audit';
import { NotFoundError } from '@/shared/errors/AppError';

import { toGuestMe, type GuestMe } from './guests.service';

type GuestScope = { readonly tenantId: string; readonly guestId: string };

// The guest's own profile photo: one file per account in the private bucket (through the media store, which accepts only PNG, JPEG or WebP by the bytes, up to 2 MB
// and the pixel limits); the account keeps only the file id. Replacing or removing deletes the old file.
export class GuestPhotoService {
  constructor(private readonly database: Database, private readonly mediaStore: TenantMediaStore) {}

  async replace(params: GuestScope & { readonly bytes: Uint8Array; readonly ip?: string | undefined }): Promise<GuestMe> {
    // Validated (type, size, dimensions) and stored before the account is touched; a refusal leaves everything as it was.
    const saved = await this.mediaStore.save({ tenantId: params.tenantId, bytes: params.bytes });
    try {
      return await this.assign({ ...params, photoMediaId: saved.id });
    } catch (error) {
      await this.mediaStore.remove({ tenantId: params.tenantId, mediaId: saved.id }).catch(() => undefined);
      throw error;
    }
  }

  async remove(params: GuestScope & { readonly ip?: string | undefined }): Promise<GuestMe> {
    return this.assign({ ...params, photoMediaId: null });
  }

  async read(params: GuestScope): Promise<TenantMedia | undefined> {
    const [row] = await this.database.select({ photoMediaId: guestAccounts.photoMediaId }).from(guestAccounts)
      .where(and(eq(guestAccounts.id, params.guestId), eq(guestAccounts.tenantId, params.tenantId)));
    if (!row?.photoMediaId) return undefined;
    return this.mediaStore.find({ tenantId: params.tenantId, mediaId: row.photoMediaId });
  }

  // Account deletion request: the photo goes at once, like the saved cards.
  async erase(params: GuestScope): Promise<void> {
    await this.assign({ ...params, photoMediaId: null }).catch((error: unknown) => { if (!(error instanceof NotFoundError)) throw error; });
  }

  private async assign(params: GuestScope & { readonly photoMediaId: string | null; readonly ip?: string | undefined }): Promise<GuestMe> {
    return this.database.transaction(async (transaction) => {
      const [current] = await transaction.select().from(guestAccounts)
        .where(and(eq(guestAccounts.id, params.guestId), eq(guestAccounts.tenantId, params.tenantId))).for('update');
      if (!current) throw new NotFoundError('Conta');
      const [updated] = await transaction.update(guestAccounts).set({ photoMediaId: params.photoMediaId }).where(eq(guestAccounts.id, current.id)).returning();
      if (!updated) throw new NotFoundError('Conta');
      if (current.photoMediaId) await this.mediaStore.remove({ tenantId: params.tenantId, mediaId: current.photoMediaId, executor: transaction });
      await recordAudit({
        executor: transaction, tenantId: params.tenantId, actorId: current.id, actorKind: AUDIT_ACTOR.GUEST, ip: params.ip,
        action: AUDIT_ACTION.GUEST_PHOTO_CHANGED, targetKind: 'guest_account', targetId: current.id, metadata: { isPhotoSet: params.photoMediaId !== null },
      });
      return toGuestMe(updated);
    });
  }
}
