// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { EmailAlreadyExistsError, type UserProfile } from '@adatechnology/user-contracts';
import type { UserModule } from '@adatechnology/user-module';
import { users } from '@adatechnology/user-module/schema';
import { eq, sql } from 'drizzle-orm';

import { environment } from '@/config/environment';
import type { Database } from '@/infra/database/connection';
import { detectImageMime } from '@/modules/catalog/productImages';
import { DatabaseTenantMediaStore } from '@/modules/media/tenantMedia.store';
import { LOCKOUT_SCOPE, LoginLockoutService } from '@/modules/security/loginLockout.service';
import { NotFoundError, ValidationError } from '@/shared/errors/AppError';

import { AUDIT_ACTION, recordAudit } from './shared/audit';
import { STAFF_ROLE, STAFF_ROLES, STAFF_STATUS, type StaffRole, type StaffStatus } from './shared/permissions.constant';
import { EmailAlreadyUsedError, LastOwnerError } from './shared/staff.errors';

// A tenant's whole team fits in one page; the last-owner rule needs every member.
const TEAM_PAGE_SIZE = 200;

export type StaffListItem = {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly role: StaffRole;
  readonly status: StaffStatus;
  readonly isLocked: boolean;
  readonly lastLoginAt: string | null;
  // Short-lived signed URL (`StaffAvatarStorage.sign`); null = no photo, the screen shows the initial.
  readonly avatarUrl: string | null;
  // Only the state of the contact checks, never the address or the number.
  readonly isEmailVerified: boolean;
  readonly isPhoneVerified: boolean;
};

type Actor = { readonly tenantId: string; readonly actorId: string; readonly ip: string };

export type CreateStaffParams = Actor & {
  readonly name: string;
  readonly email: string;
  readonly password: string;
  readonly role: StaffRole;
};

export type UpdateStaffParams = Actor & {
  readonly staffId: string;
  readonly name?: string | undefined;
  readonly role?: StaffRole | undefined;
  readonly status?: StaffStatus | undefined;
  readonly unlock?: boolean | undefined;
};

export function toStaffRole(role: string): StaffRole {
  return (STAFF_ROLES as readonly string[]).includes(role) ? (role as StaffRole) : STAFF_ROLE.FRONT_DESK;
}

function toListItem(profile: UserProfile): StaffListItem {
  return {
    id: profile.id,
    name: profile.name,
    email: profile.email,
    role: toStaffRole(profile.role),
    status: profile.isActive ? STAFF_STATUS.ACTIVE : STAFF_STATUS.INACTIVE,
    isLocked: profile.lockedUntil !== undefined,
    lastLoginAt: profile.lastSeenAt ? new Date(profile.lastSeenAt).toISOString() : null,
    avatarUrl: profile.avatarUrl ?? null,
    isEmailVerified: profile.emailVerified === true,
    isPhoneVerified: profile.phoneVerified === true,
  };
}

// The team lives in `user-module` (audience `staff`); the Reservada keeps its roles, the last-owner rule and the audit.
export class StaffUsersService {
  private readonly lockout: LoginLockoutService;

  constructor(private readonly database: Database, private readonly userModule: UserModule) {
    this.lockout = new LoginLockoutService(database, environment.JWT_SECRET);
  }

  async list(tenantId: string): Promise<StaffListItem[]> {
    const page = await this.userModule.useCases.listUsers.execute({ companyId: tenantId, page: 1, perPage: TEAM_PAGE_SIZE });
    return page.data.map(toListItem)
      .sort((left, right) => left.status.localeCompare(right.status) || left.name.localeCompare(right.name, 'pt-BR'));
  }

  async findProfile(params: { readonly tenantId: string; readonly staffId: string }): Promise<StaffListItem> {
    const profile = await this.userModule.useCases.getProfile.execute({ id: params.staffId, companyId: params.tenantId })
      .catch(() => { throw new NotFoundError('Usuário'); });
    return toListItem(profile);
  }

  async create(params: CreateStaffParams): Promise<StaffListItem> {
    const created = await this.createUser(params);
    await recordAudit({
      executor: this.database, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip,
      action: AUDIT_ACTION.STAFF_CREATED, targetKind: 'staff', targetId: created.id, metadata: { role: params.role },
    });
    return created;
  }

  async createInitialOwner(params: Omit<CreateStaffParams, 'actorId' | 'role'>): Promise<StaffListItem> {
    const created = await this.createUser({ ...params, role: STAFF_ROLE.OWNER });
    await recordAudit({
      executor: this.database, tenantId: params.tenantId, actorId: undefined, actorKind: 'system', ip: params.ip,
      action: AUDIT_ACTION.STAFF_CREATED, targetKind: 'staff', targetId: created.id, metadata: { role: STAFF_ROLE.OWNER },
    });
    return created;
  }

  async update(params: UpdateStaffParams): Promise<StaffListItem> {
    const current = await this.findProfile(params);
    const isLosingOwner = current.role === STAFF_ROLE.OWNER && current.status === STAFF_STATUS.ACTIVE
      && ((params.role !== undefined && params.role !== STAFF_ROLE.OWNER) || params.status === STAFF_STATUS.INACTIVE);
    if (!isLosingOwner) return this.applyUpdate({ params, current });
    // The advisory lock lives until commit, so a second demotion waits here and then sees the first one's result.
    return this.database.transaction(async (transaction) => {
      await transaction.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`last-owner:${params.tenantId}`}))`);
      await this.ensureAnotherActiveOwner({ tenantId: params.tenantId, staffId: current.id });
      return this.applyUpdate({ params, current });
    });
  }

  private async applyUpdate(args: { readonly params: UpdateStaffParams; readonly current: StaffListItem }): Promise<StaffListItem> {
    const { params, current } = args;
    const { useCases } = this.userModule;
    if (params.name !== undefined && params.name.trim() !== current.name) {
      await useCases.updateProfile.execute({ id: current.id, name: params.name.trim(), companyId: params.tenantId });
    }
    const hasAdminChange = params.role !== undefined || params.status !== undefined || params.unlock === true;
    const updated = hasAdminChange
      ? await useCases.updateUser.execute({
        id: current.id, companyId: params.tenantId,
        ...(params.role !== undefined ? { role: params.role } : {}),
        ...(params.status !== undefined ? { isActive: params.status === STAFF_STATUS.ACTIVE } : {}),
        ...(params.unlock ? { unlock: true } : {}),
      })
      : await useCases.getProfile.execute({ id: current.id, companyId: params.tenantId });
    if (params.unlock) await this.clearLockout({ tenantId: params.tenantId, email: current.email });
    await recordAudit({
      executor: this.database, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip,
      action: params.status === STAFF_STATUS.INACTIVE ? AUDIT_ACTION.STAFF_DEACTIVATED : AUDIT_ACTION.STAFF_UPDATED,
      targetKind: 'staff', targetId: current.id, metadata: { role: params.role, status: params.status, unlocked: params.unlock === true },
    });
    return toListItem(updated);
  }

  clearLockout(params: { readonly tenantId: string; readonly email: string }): Promise<void> {
    return this.lockout.clear({ tenantId: params.tenantId, scope: LOCKOUT_SCOPE.STAFF, identifier: params.email.toLowerCase() });
  }

  // Another user's password, set by the owner; the module revokes that user's sessions and clears a lockout.
  async resetPassword(params: Actor & { readonly staffId: string; readonly password: string }): Promise<void> {
    const target = await this.findProfile({ tenantId: params.tenantId, staffId: params.staffId });
    await this.userModule.useCases.setUserPassword.execute({
      id: target.id, password: params.password, companyId: params.tenantId, actorUserId: params.actorId,
    });
    await this.clearLockout({ tenantId: params.tenantId, email: target.email });
    await recordAudit({
      executor: this.database, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip,
      action: AUDIT_ACTION.STAFF_PASSWORD_RESET, targetKind: 'staff', targetId: target.id,
    });
  }

  // The tenant check is `findProfile`: another company's id is a 404 before any byte is stored.
  async setAvatar(params: Actor & { readonly staffId: string; readonly bytes: Uint8Array }): Promise<StaffListItem> {
    const target = await this.findProfile({ tenantId: params.tenantId, staffId: params.staffId });
    const contentType = detectImageMime(params.bytes);
    if (!contentType) throw new ValidationError('Use uma foto JPEG, PNG ou WebP');
    const updated = await this.userModule.useCases.setAvatar.execute({ userId: target.id, body: params.bytes, contentType });
    await recordAudit({
      executor: this.database, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip,
      action: AUDIT_ACTION.STAFF_AVATAR_CHANGED, targetKind: 'staff', targetId: target.id,
    });
    return toListItem(updated);
  }

  async removeAvatar(params: Actor & { readonly staffId: string }): Promise<StaffListItem> {
    const target = await this.findProfile({ tenantId: params.tenantId, staffId: params.staffId });
    const [row] = await this.database.select({ avatarKey: users.avatarKey }).from(users).where(eq(users.id, target.id));
    await this.database.update(users).set({ avatarKey: null, updatedAt: new Date() }).where(eq(users.id, target.id));
    if (row?.avatarKey) await new DatabaseTenantMediaStore(this.database).remove({ tenantId: params.tenantId, mediaId: row.avatarKey }).catch(() => undefined);
    await recordAudit({
      executor: this.database, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip,
      action: AUDIT_ACTION.STAFF_AVATAR_CHANGED, targetKind: 'staff', targetId: target.id, metadata: { removed: true },
    });
    return this.findProfile({ tenantId: params.tenantId, staffId: target.id });
  }

  private async createUser(params: Omit<CreateStaffParams, 'actorId' | 'ip'>): Promise<StaffListItem> {
    const profile = await this.userModule.useCases.createUser.execute({
      email: params.email.trim().toLowerCase(), name: params.name.trim(), password: params.password, role: params.role, companyId: params.tenantId,
    }).catch((error: unknown) => {
      if (error instanceof EmailAlreadyExistsError) throw new EmailAlreadyUsedError();
      throw error;
    });
    return toListItem(profile);
  }

  private async ensureAnotherActiveOwner(params: { readonly tenantId: string; readonly staffId: string }): Promise<void> {
    const team = await this.list(params.tenantId);
    const hasOther = team.some((member) => member.id !== params.staffId && member.role === STAFF_ROLE.OWNER && member.status === STAFF_STATUS.ACTIVE);
    if (!hasOther) throw new LastOwnerError();
  }
}
