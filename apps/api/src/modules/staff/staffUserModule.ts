// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createUserModule, type UserModule } from '@adatechnology/user-module';

import type { Environment } from '@/config/environment';
import type { Database } from '@/infra/database/connection';

import { AUDIT_ACTION, recordAudit } from './shared/audit';
import { ACCESS_TOKEN_TTL_SECONDS } from './shared/tokens';

export const STAFF_AUDIENCE = 'staff';
export const STAFF_REFRESH_COOKIE = 'reservada_staff_refresh';
export const STAFF_REFRESH_COOKIE_PATH = '/v1/auth';
const LOCKOUT = { maxFailedAttempts: 5, lockMinutes: 15 } as const;
// Strict reuse: a rotated token shown again revokes every session of that user.
const REFRESH_REUSE_GRACE_SECONDS = 0;

// Login and users of the panel team: `user-module` with the `staff` audience, one company per tenant (company id =
// tenant id). The Reservada keeps its own audit trail through the module hooks.
export function createStaffUserModule(params: { readonly database: Database; readonly environment: Environment }): Promise<UserModule> {
  const { database } = params;
  const audit = (event: { readonly companyId?: string | undefined }, entry: Omit<Parameters<typeof recordAudit>[0], 'executor' | 'tenantId'>) =>
    event.companyId ? recordAudit({ executor: database, tenantId: event.companyId, ...entry }) : Promise.resolve();
  return createUserModule({
    db: database,
    config: {
      tenancy: { mode: 'multi' },
      audience: STAFF_AUDIENCE,
      lockout: LOCKOUT,
      accessToken: { secret: params.environment.JWT_SECRET, expiresInSeconds: ACCESS_TOKEN_TTL_SECONDS },
      refreshToken: {
        cookieName: STAFF_REFRESH_COOKIE, cookiePath: STAFF_REFRESH_COOKIE_PATH, sameSite: 'lax', reuseGraceSeconds: REFRESH_REUSE_GRACE_SECONDS,
        rememberExpiresInSeconds: 30 * 24 * 60 * 60, sessionExpiresInSeconds: 12 * 60 * 60,
      },
    },
    hooks: {
      onLoginSucceeded: (event) => audit(event, { actorId: event.userId, action: AUDIT_ACTION.STAFF_LOGIN, ip: event.ipAddress }),
      onLoginFailed: (event) => audit(event, {
        actorId: event.userId, action: AUDIT_ACTION.STAFF_LOGIN_FAILED, ip: event.ipAddress, metadata: { reason: event.reason },
      }),
      onUserLocked: (event) => audit(event, {
        actorId: event.userId, action: AUDIT_ACTION.STAFF_LOCKED, targetKind: 'staff', targetId: event.userId,
        metadata: { lockedUntil: event.lockedUntil.toISOString() },
      }),
    },
  });
}
