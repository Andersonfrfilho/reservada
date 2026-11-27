// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHmac } from 'node:crypto';

import { and, eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { authLockouts } from '@/infra/database/schema';
import { RateLimitedError } from '@/shared/errors/AppError';

import { applyFailure, isLocked, type LockoutState } from './loginLockout.policy';

export const LOCKOUT_SCOPE = { GUEST: 'guest', STAFF: 'staff' } as const;
export type LockoutScope = (typeof LOCKOUT_SCOPE)[keyof typeof LOCKOUT_SCOPE];

export type LockoutSubject = { readonly tenantId: string; readonly scope: LockoutScope; readonly identifier: string };
export type FailureOutcome = { readonly lockedUntil: Date | undefined; readonly lockLevel: number; readonly hasJustLocked: boolean };

// Persisted per account (known or not), so a restart or a new deploy never hands the attacker a clean slate.
export class LoginLockoutService {
  constructor(private readonly database: Database, private readonly secret: string) {}

  async assertNotLocked(subject: LockoutSubject): Promise<void> {
    const [row] = await this.database.select().from(authLockouts).where(this.matching(subject));
    const now = new Date();
    if (row?.lockedUntil && isLocked({ state: row, now })) throw new RateLimitedError(Math.ceil((row.lockedUntil.getTime() - now.getTime()) / 1000));
  }

  async registerFailure(subject: LockoutSubject): Promise<FailureOutcome> {
    const identifierHash = this.hashIdentifier(subject);
    return this.database.transaction(async (transaction) => {
      await transaction.insert(authLockouts).values({ tenantId: subject.tenantId, scope: subject.scope, identifierHash }).onConflictDoNothing();
      const [row] = await transaction.select().from(authLockouts).where(this.matching(subject)).for('update');
      if (!row) throw new Error('lockout row missing after insert');
      const next = applyFailure({ state: toState(row), now: new Date() });
      await transaction.update(authLockouts)
        .set({ failures: next.failures, lockLevel: next.lockLevel, lockedUntil: next.lockedUntil, lastFailureAt: next.lastFailureAt })
        .where(eq(authLockouts.id, row.id));
      return { lockedUntil: next.lockedUntil ?? undefined, lockLevel: next.lockLevel, hasJustLocked: next.hasJustLocked };
    });
  }

  async clear(subject: LockoutSubject): Promise<void> {
    await this.database.delete(authLockouts).where(this.matching(subject));
  }

  private matching(subject: LockoutSubject) {
    return and(eq(authLockouts.tenantId, subject.tenantId), eq(authLockouts.scope, subject.scope), eq(authLockouts.identifierHash, this.hashIdentifier(subject)));
  }

  private hashIdentifier(subject: LockoutSubject): string {
    return createHmac('sha256', this.secret).update(`lockout:${subject.scope}:${subject.identifier}`).digest('hex');
  }
}

function toState(row: typeof authLockouts.$inferSelect): LockoutState {
  return { failures: row.failures, lockLevel: row.lockLevel, lockedUntil: row.lockedUntil, lastFailureAt: row.lastFailureAt };
}
