// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, asc, eq, ne } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { staffUsers } from '@/infra/database/schema';
import { NotFoundError } from '@/shared/errors/AppError';

import { AUDIT_ACTION, recordAudit } from './shared/audit';
import { STAFF_ROLE, STAFF_STATUS, type StaffRole, type StaffStatus } from './shared/permissions.constant';
import { EmailAlreadyUsedError, LastOwnerError } from './shared/staff.errors';
import type { StaffAuthService } from './staffAuth.service';

export type StaffListItem = {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly role: StaffRole;
  readonly status: StaffStatus;
  readonly lastLoginAt: string | null;
  readonly createdAt: string;
};

export type CreateStaffParams = {
  readonly tenantId: string;
  readonly actorId: string;
  readonly ip: string;
  readonly name: string;
  readonly email: string;
  readonly password: string;
  readonly role: StaffRole;
};

export type UpdateStaffParams = {
  readonly tenantId: string;
  readonly actorId: string;
  readonly ip: string;
  readonly staffId: string;
  readonly name?: string | undefined;
  readonly role?: StaffRole | undefined;
  readonly status?: StaffStatus | undefined;
  readonly password?: string | undefined;
};

export class StaffUsersService {
  constructor(private readonly database: Database, private readonly staffAuthService: StaffAuthService) {}

  async list(tenantId: string): Promise<StaffListItem[]> {
    const rows = await this.database.select().from(staffUsers)
      .where(eq(staffUsers.tenantId, tenantId))
      .orderBy(asc(staffUsers.status), asc(staffUsers.name));
    return rows.map(toListItem);
  }

  async findProfile(params: { readonly tenantId: string; readonly staffId: string }): Promise<StaffListItem> {
    const [row] = await this.database.select().from(staffUsers)
      .where(and(eq(staffUsers.tenantId, params.tenantId), eq(staffUsers.id, params.staffId)));
    if (!row) throw new NotFoundError('Usuário');
    return toListItem(row);
  }

  async create(params: CreateStaffParams): Promise<StaffListItem> {
    const email = params.email.trim().toLowerCase();
    await this.ensureEmailFree({ tenantId: params.tenantId, email, exceptId: undefined });
    const [row] = await this.database.insert(staffUsers).values({
      tenantId: params.tenantId,
      name: params.name.trim(),
      email,
      passwordHash: await Bun.password.hash(params.password),
      role: params.role,
    }).returning();
    if (!row) throw new NotFoundError('Usuário');
    await recordAudit({
      executor: this.database, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip,
      action: AUDIT_ACTION.STAFF_CREATED, targetKind: 'staff', targetId: row.id, metadata: { role: params.role },
    });
    return toListItem(row);
  }

  async createInitialOwner(params: Omit<CreateStaffParams, 'actorId' | 'role'>): Promise<StaffListItem> {
    const [row] = await this.database.insert(staffUsers).values({
      tenantId: params.tenantId, name: params.name.trim(), email: params.email.trim().toLowerCase(),
      passwordHash: await Bun.password.hash(params.password), role: STAFF_ROLE.OWNER,
    }).returning();
    if (!row) throw new NotFoundError('Usuário');
    await recordAudit({
      executor: this.database, tenantId: params.tenantId, actorId: undefined, actorKind: 'system', ip: params.ip,
      action: AUDIT_ACTION.STAFF_CREATED, targetKind: 'staff', targetId: row.id, metadata: { role: STAFF_ROLE.OWNER },
    });
    return toListItem(row);
  }

  async update(params: UpdateStaffParams): Promise<StaffListItem> {
    const current = await this.findRow(params);
    const isLosingOwner = current.role === STAFF_ROLE.OWNER && current.status === STAFF_STATUS.ACTIVE
      && ((params.role !== undefined && params.role !== STAFF_ROLE.OWNER) || params.status === STAFF_STATUS.INACTIVE);
    if (isLosingOwner) await this.ensureAnotherActiveOwner({ tenantId: params.tenantId, staffId: current.id });
    const [row] = await this.database.update(staffUsers).set({
      ...(params.name !== undefined ? { name: params.name.trim() } : {}),
      ...(params.role !== undefined ? { role: params.role } : {}),
      ...(params.status !== undefined ? { status: params.status } : {}),
      ...(params.password !== undefined ? { passwordHash: await Bun.password.hash(params.password), failedLogins: 0, lockedUntil: null } : {}),
      updatedAt: new Date(),
    }).where(eq(staffUsers.id, current.id)).returning();
    if (!row) throw new NotFoundError('Usuário');
    if (params.status === STAFF_STATUS.INACTIVE || params.role !== undefined || params.password !== undefined) {
      await this.staffAuthService.revokeAllSessions(current.id);
    }
    await recordAudit({
      executor: this.database, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip,
      action: params.status === STAFF_STATUS.INACTIVE ? AUDIT_ACTION.STAFF_DEACTIVATED : AUDIT_ACTION.STAFF_UPDATED,
      targetKind: 'staff', targetId: current.id,
      metadata: { role: params.role, status: params.status, passwordChanged: params.password !== undefined },
    });
    return toListItem(row);
  }

  private async findRow(params: { readonly tenantId: string; readonly staffId: string }): Promise<typeof staffUsers.$inferSelect> {
    const [row] = await this.database.select().from(staffUsers)
      .where(and(eq(staffUsers.tenantId, params.tenantId), eq(staffUsers.id, params.staffId)));
    if (!row) throw new NotFoundError('Usuário');
    return row;
  }

  private async ensureEmailFree(params: { tenantId: string; email: string; exceptId: string | undefined }): Promise<void> {
    const [existing] = await this.database.select({ id: staffUsers.id }).from(staffUsers)
      .where(and(eq(staffUsers.tenantId, params.tenantId), eq(staffUsers.email, params.email)));
    if (existing && existing.id !== params.exceptId) throw new EmailAlreadyUsedError();
  }

  private async ensureAnotherActiveOwner(params: { tenantId: string; staffId: string }): Promise<void> {
    const [other] = await this.database.select({ id: staffUsers.id }).from(staffUsers).where(and(
      eq(staffUsers.tenantId, params.tenantId),
      eq(staffUsers.role, STAFF_ROLE.OWNER),
      eq(staffUsers.status, STAFF_STATUS.ACTIVE),
      ne(staffUsers.id, params.staffId),
    ));
    if (!other) throw new LastOwnerError();
  }
}

function toListItem(row: typeof staffUsers.$inferSelect): StaffListItem {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role as StaffRole,
    status: row.status as StaffStatus,
    lastLoginAt: row.lastLoginAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}
