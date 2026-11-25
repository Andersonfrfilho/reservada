// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq, gt, isNull } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { staffSessions, staffUsers } from '@/infra/database/schema';
import { UnauthenticatedError } from '@/shared/errors/AppError';

import { AUDIT_ACTION, recordAudit } from './shared/audit';
import { STAFF_STATUS, type StaffRole } from './shared/permissions.constant';
import { AccountInactiveError, AccountLockedError, InvalidCredentialsError } from './shared/staff.errors';
import { REFRESH_TOKEN_TTL_SECONDS, createAccessToken, generateOpaqueToken, hashToken } from './shared/tokens';

const MAX_FAILED_LOGINS = 5;
const LOCK_MINUTES = 15;
const DUMMY_PASSWORD_HASH = await Bun.password.hash('reservada-timing-guard');

export type StaffProfile = {
  readonly id: string;
  readonly tenantId: string;
  readonly name: string;
  readonly email: string;
  readonly role: StaffRole;
};

export type StaffSessionResult = {
  readonly accessToken: string;
  readonly refreshToken: string;
  readonly staff: StaffProfile;
};

export type LoginStaffParams = {
  readonly tenantId: string;
  readonly email: string;
  readonly password: string;
  readonly ip: string;
};

type RegisterFailureParams = {
  readonly staffId: string;
  readonly tenantId: string;
  readonly failedLogins: number;
  readonly ip: string;
};

export class StaffAuthService {
  constructor(private readonly database: Database) {}

  async login(params: LoginStaffParams): Promise<StaffSessionResult> {
    const email = params.email.trim().toLowerCase();
    const [staff] = await this.database.select().from(staffUsers)
      .where(and(eq(staffUsers.tenantId, params.tenantId), eq(staffUsers.email, email)));
    if (!staff) {
      await Bun.password.verify(params.password, DUMMY_PASSWORD_HASH);
      throw new InvalidCredentialsError();
    }
    if (staff.lockedUntil && staff.lockedUntil.getTime() > Date.now()) {
      throw new AccountLockedError(Math.ceil((staff.lockedUntil.getTime() - Date.now()) / 60_000));
    }
    const isValid = await Bun.password.verify(params.password, staff.passwordHash);
    if (!isValid) {
      return this.registerFailure({ staffId: staff.id, tenantId: staff.tenantId, failedLogins: staff.failedLogins, ip: params.ip });
    }
    if (staff.status !== STAFF_STATUS.ACTIVE) throw new AccountInactiveError();
    await this.database.update(staffUsers)
      .set({ failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() })
      .where(eq(staffUsers.id, staff.id));
    await recordAudit({ executor: this.database, tenantId: staff.tenantId, actorId: staff.id, action: AUDIT_ACTION.STAFF_LOGIN, ip: params.ip });
    return this.openSession(toProfile(staff));
  }

  async refresh(refreshToken: string): Promise<StaffSessionResult> {
    const [row] = await this.database.select({ session: staffSessions, staff: staffUsers })
      .from(staffSessions)
      .innerJoin(staffUsers, eq(staffUsers.id, staffSessions.staffId))
      .where(and(
        eq(staffSessions.refreshHash, hashToken(refreshToken)),
        isNull(staffSessions.revokedAt),
        gt(staffSessions.expiresAt, new Date()),
      ));
    if (!row || row.staff.status !== STAFF_STATUS.ACTIVE) throw new UnauthenticatedError();
    await this.database.update(staffSessions).set({ revokedAt: new Date() }).where(eq(staffSessions.id, row.session.id));
    return this.openSession(toProfile(row.staff));
  }

  async logout(refreshToken: string | undefined): Promise<void> {
    if (!refreshToken) return;
    await this.database.update(staffSessions)
      .set({ revokedAt: new Date() })
      .where(eq(staffSessions.refreshHash, hashToken(refreshToken)));
  }

  async revokeAllSessions(staffId: string): Promise<void> {
    await this.database.update(staffSessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(staffSessions.staffId, staffId), isNull(staffSessions.revokedAt)));
  }

  private async registerFailure(params: RegisterFailureParams): Promise<never> {
    const failedLogins = params.failedLogins + 1;
    const shouldLock = failedLogins >= MAX_FAILED_LOGINS;
    await this.database.update(staffUsers).set({
      failedLogins: shouldLock ? 0 : failedLogins,
      lockedUntil: shouldLock ? new Date(Date.now() + LOCK_MINUTES * 60_000) : null,
    }).where(eq(staffUsers.id, params.staffId));
    await recordAudit({
      executor: this.database,
      tenantId: params.tenantId,
      actorId: params.staffId,
      action: shouldLock ? AUDIT_ACTION.STAFF_LOCKED : AUDIT_ACTION.STAFF_LOGIN_FAILED,
      ip: params.ip,
    });
    if (shouldLock) throw new AccountLockedError(LOCK_MINUTES);
    throw new InvalidCredentialsError();
  }

  private async openSession(staff: StaffProfile): Promise<StaffSessionResult> {
    const refreshToken = generateOpaqueToken();
    await this.database.insert(staffSessions).values({
      staffId: staff.id,
      refreshHash: hashToken(refreshToken),
      expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_SECONDS * 1000),
    });
    const accessToken = await createAccessToken({ staffId: staff.id, tenantId: staff.tenantId, role: staff.role });
    return { accessToken, refreshToken, staff };
  }
}

export function toProfile(staff: typeof staffUsers.$inferSelect): StaffProfile {
  return { id: staff.id, tenantId: staff.tenantId, name: staff.name, email: staff.email, role: staff.role as StaffRole };
}
