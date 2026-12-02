// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createUserModule, DEFAULT_REFRESH_REUSE_GRACE_SECONDS, type UserModule } from '@adatechnology/user-module';

import { BRAZIL_MOBILE, canonicalGuestPhone } from '@/modules/guests/guestIdentity';

import type { Environment } from '@/config/environment';
import type { Database } from '@/infra/database/connection';

import { staffMailBridge } from '@/modules/mail/staffMailBridge';

import { AUDIT_ACTION, recordAudit } from './shared/audit';
import { ACCESS_TOKEN_TTL_SECONDS } from './shared/tokens';
import { StaffAvatarStorage } from './staffAvatarStorage';

export const STAFF_AUDIENCE = 'staff';
export const STAFF_REFRESH_COOKIE = 'reservada_staff_refresh';
export const STAFF_REFRESH_COOKIE_PATH = '/v1/auth';
const LOCKOUT = { maxFailedAttempts: 5, lockMinutes: 15 } as const;
// Two tabs (or StrictMode) refreshing the same cookie together is a race, not theft: inside this window the loser only gets 401.
const REFRESH_REUSE_GRACE_SECONDS = DEFAULT_REFRESH_REUSE_GRACE_SECONDS;
const PASSWORD_RESET_TTL_SECONDS = 60 * 60;
const EMAIL_CHANGE_TTL_SECONDS = 24 * 60 * 60;
export const STAFF_CONFIRM_EMAIL_PATH = '/painel/confirmar-email';
const DAY_SECONDS = 24 * 60 * 60;
// Remembered login: 30 days per renewal; without it, 12 h. The absolute ceiling is a single value for both modes, so it is the longer one; the 12 h renewal still bounds the other.
const REMEMBERED_SESSION_SECONDS = 30 * DAY_SECONDS;
const SESSION_ONLY_SECONDS = 12 * 60 * 60;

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
      passwordReset: { resetUrlTemplate: `${params.environment.PANEL_ORIGIN.replace(/\/$/, '')}/painel/redefinir-senha?token={token}`, tokenExpiresInSeconds: PASSWORD_RESET_TTL_SECONDS },
      emailChange: { confirmUrlTemplate: `${params.environment.PANEL_ORIGIN.replace(/\/$/, '')}${STAFF_CONFIRM_EMAIL_PATH}?token={token}`, tokenExpiresInSeconds: EMAIL_CHANGE_TTL_SECONDS },
      phone: { normalize: (raw) => { const phone = canonicalGuestPhone(raw); return phone && BRAZIL_MOBILE.test(phone) ? phone : undefined; } },
      accessToken: { secret: params.environment.JWT_SECRET, expiresInSeconds: ACCESS_TOKEN_TTL_SECONDS },
      refreshToken: {
        cookieName: STAFF_REFRESH_COOKIE, cookiePath: STAFF_REFRESH_COOKIE_PATH, sameSite: 'strict', reuseGraceSeconds: REFRESH_REUSE_GRACE_SECONDS,
        rememberExpiresInSeconds: REMEMBERED_SESSION_SECONDS, absoluteExpiresInSeconds: REMEMBERED_SESSION_SECONDS, sessionExpiresInSeconds: SESSION_ONLY_SECONDS,
      },
    },
    providers: { avatar: new StaffAvatarStorage(database, params.environment.JWT_SECRET) },
    hooks: {
      onPasswordResetRequested: async (event) => {
        if (event.companyId) await staffMailBridge.passwordResetRequested?.({ tenantId: event.companyId, email: event.email, resetUrl: event.resetUrl });
      },
      onEmailChangeRequested: async (event) => {
        if (event.companyId) await staffMailBridge.emailChangeRequested?.({ tenantId: event.companyId, userId: event.userId, newEmail: event.newEmail, confirmUrl: event.confirmUrl });
      },
      onEmailChanged: async (event) => {
        await audit(event, { actorId: event.userId, action: AUDIT_ACTION.STAFF_EMAIL_CHANGED, targetKind: 'staff', targetId: event.userId });
        if (event.companyId) await staffMailBridge.emailChanged?.({ tenantId: event.companyId, userId: event.userId, previousEmail: event.previousEmail, newEmail: event.newEmail });
      },
      onPhoneChanged: (event) => audit(event, { actorId: event.userId, action: AUDIT_ACTION.STAFF_PHONE_CHANGED, targetKind: 'staff', targetId: event.userId }),
      onPasswordChanged: (event) => event.changedByUserId ? Promise.resolve() : audit(event, { actorId: event.userId, action: AUDIT_ACTION.STAFF_PASSWORD_CHANGED, targetKind: 'staff', targetId: event.userId }),
      onAccountRecovered: (event) => audit(event, {
        actorId: event.actorUserId, action: AUDIT_ACTION.STAFF_RECOVERED, targetKind: 'staff', targetId: event.userId,
        metadata: { isEmailUpdated: event.isEmailUpdated, isUnlocked: event.isUnlocked, isResetSent: event.isResetSent },
      }),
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
