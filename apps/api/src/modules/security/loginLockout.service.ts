// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createLoginLockout, LoginLockedError, type LoginLockout } from '@adatechnology/login-lockout';
import { createDrizzleLockoutStore, loginLockouts } from '@adatechnology/login-lockout/drizzle';

import type { Database } from '@/infra/database/connection';
import { RateLimitedError } from '@/shared/errors/AppError';

export const LOCKOUT_SCOPE = { GUEST: 'guest', STAFF: 'staff' } as const;
export type LockoutScope = (typeof LOCKOUT_SCOPE)[keyof typeof LOCKOUT_SCOPE];

export type LockoutSubject = { readonly tenantId: string; readonly scope: LockoutScope; readonly identifier: string };
export type FailureOutcome = { readonly lockedUntil: Date | undefined; readonly lockLevel: number; readonly hasJustLocked: boolean };

// `@adatechnology/login-lockout` (5 failures -> 15 min, then 30, 60 ... up to 24 h, forgiven after 24 h) persisted per account,
// known or not; this wrapper keeps the tenant-shaped subject and answers a lock with the app's 429 + Retry-After.
export class LoginLockoutService {
  private readonly lockout: LoginLockout;

  constructor(database: Database, secret: string) {
    this.lockout = createLoginLockout({ store: createDrizzleLockoutStore({ database, table: loginLockouts }), secret });
  }

  async assertNotLocked(subject: LockoutSubject): Promise<void> {
    try {
      await this.lockout.assertNotLocked(toSdkSubject(subject));
    } catch (error) {
      if (error instanceof LoginLockedError) throw new RateLimitedError(error.retryAfterSeconds);
      throw error;
    }
  }

  async registerFailure(subject: LockoutSubject): Promise<FailureOutcome> {
    const { lockedUntil, lockLevel, hasJustLocked } = await this.lockout.registerFailure(toSdkSubject(subject));
    return { lockedUntil, lockLevel, hasJustLocked };
  }

  clear(subject: LockoutSubject): Promise<void> {
    return this.lockout.clear(toSdkSubject(subject));
  }
}

function toSdkSubject(subject: LockoutSubject) {
  return { partition: subject.tenantId, scope: subject.scope, identifier: subject.identifier };
}
