// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, asc, eq, getTableColumns } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { menuItems } from '@/infra/database/schema';
import { AUDIT_ACTION, recordAudit } from '@/modules/staff/shared/audit';
import type { ActorParams } from '@/modules/tenants/tenants.service';
import { DomainError, NotFoundError } from '@/shared/errors/AppError';
import { ERROR_CODES } from '@/shared/errors/codes';

export const MAXIMUM_PHOTO_BYTES = 2 * 1024 * 1024;

export type MenuItemInput = {
  readonly category: string;
  readonly name: string;
  readonly description: string;
  readonly priceCents: number;
  readonly isAvailable: boolean;
  readonly weekdays: number[];
  readonly serveFrom: string | null;
  readonly serveUntil: string | null;
  readonly position: number;
};

export type MenuItemView = MenuItemInput & { readonly id: string; readonly photoUrl: string | null };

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
  const header = new TextDecoder().decode(bytes.slice(0, 12));
  if (header.startsWith('RIFF') && header.slice(8, 12) === 'WEBP') return 'image/webp';
  return undefined;
}

type MenuItemRow = typeof menuItems.$inferSelect;
type MenuItemSummaryRow = Omit<MenuItemRow, 'photo'>;
const { photo: _photoColumn, ...SUMMARY_COLUMNS } = getTableColumns(menuItems);

export class MenuItemsService {
  constructor(private readonly database: Database) {}

  async list(params: { readonly tenantId: string; readonly onlyAvailable?: boolean }): Promise<MenuItemView[]> {
    const conditions = [eq(menuItems.tenantId, params.tenantId)];
    if (params.onlyAvailable) conditions.push(eq(menuItems.isAvailable, true));
    const rows = await this.database.select(SUMMARY_COLUMNS).from(menuItems).where(and(...conditions))
      .orderBy(asc(menuItems.category), asc(menuItems.position), asc(menuItems.name));
    return rows.map(toView);
  }

  async create(params: ActorParams & { readonly input: MenuItemInput }): Promise<MenuItemView> {
    const [row] = await this.database.insert(menuItems).values({ tenantId: params.tenantId, ...normalize(params.input) }).returning();
    if (!row) throw new NotFoundError('Item do cardápio');
    return toView(row);
  }

  async update(params: ActorParams & { readonly menuItemId: string; readonly input: MenuItemInput }): Promise<MenuItemView> {
    const current = await this.findRow(params);
    const row = await this.updateRow({ ...params, values: { ...normalize(params.input), updatedAt: new Date() } });
    if (current.priceCents !== params.input.priceCents) {
      await recordAudit({
        executor: this.database, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip,
        action: AUDIT_ACTION.MENU_ITEM_PRICE_CHANGED, targetKind: 'menu_item', targetId: row.id,
        metadata: { from: current.priceCents, to: params.input.priceCents },
      });
    }
    return toView(row);
  }

  async remove(params: { readonly tenantId: string; readonly menuItemId: string }): Promise<void> {
    const deleted = await this.database.delete(menuItems)
      .where(and(eq(menuItems.tenantId, params.tenantId), eq(menuItems.id, params.menuItemId))).returning({ id: menuItems.id });
    if (deleted.length === 0) throw new NotFoundError('Item do cardápio');
  }

  async setPhoto(params: { readonly tenantId: string; readonly menuItemId: string; readonly bytes: Uint8Array }): Promise<MenuItemView> {
    if (params.bytes.byteLength > MAXIMUM_PHOTO_BYTES) throw new PhotoTooLargeError();
    const mime = detectImageMime(params.bytes);
    if (!mime) throw new PhotoTypeNotAllowedError();
    const row = await this.updateRow({ ...params, values: { photo: Buffer.from(params.bytes), photoMime: mime, photoUpdatedAt: new Date() } });
    return toView(row);
  }

  async removePhoto(params: { readonly tenantId: string; readonly menuItemId: string }): Promise<MenuItemView> {
    const row = await this.updateRow({ ...params, values: { photo: null, photoMime: null, photoUpdatedAt: new Date() } });
    return toView(row);
  }

  async getPhoto(menuItemId: string): Promise<{ bytes: Buffer; mime: string } | undefined> {
    const [row] = await this.database.select({ photo: menuItems.photo, photoMime: menuItems.photoMime })
      .from(menuItems).where(eq(menuItems.id, menuItemId));
    if (!row?.photo || !row.photoMime) return undefined;
    return { bytes: row.photo, mime: row.photoMime };
  }

  private async findRow(params: { readonly tenantId: string; readonly menuItemId: string }): Promise<MenuItemRow> {
    const [row] = await this.database.select().from(menuItems)
      .where(and(eq(menuItems.tenantId, params.tenantId), eq(menuItems.id, params.menuItemId)));
    if (!row) throw new NotFoundError('Item do cardápio');
    return row;
  }

  private async updateRow(params: {
    readonly tenantId: string;
    readonly menuItemId: string;
    readonly values: Partial<typeof menuItems.$inferInsert>;
  }): Promise<MenuItemRow> {
    const [row] = await this.database.update(menuItems).set(params.values)
      .where(and(eq(menuItems.tenantId, params.tenantId), eq(menuItems.id, params.menuItemId))).returning();
    if (!row) throw new NotFoundError('Item do cardápio');
    return row;
  }
}

function normalize(input: MenuItemInput): MenuItemInput {
  return { ...input, category: input.category.trim(), name: input.name.trim(), weekdays: [...new Set(input.weekdays)].sort() };
}

function toView(row: MenuItemSummaryRow): MenuItemView {
  return {
    id: row.id,
    category: row.category,
    name: row.name,
    description: row.description,
    priceCents: row.priceCents,
    isAvailable: row.isAvailable,
    weekdays: row.weekdays,
    serveFrom: row.serveFrom,
    serveUntil: row.serveUntil,
    position: row.position,
    photoUrl: row.photoMime ? `/v1/public/menu-items/${row.id}/photo?v=${row.photoUpdatedAt?.getTime() ?? 0}` : null,
  };
}
