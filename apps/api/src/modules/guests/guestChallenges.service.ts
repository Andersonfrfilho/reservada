// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, desc, eq, gt, isNull, sql } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { guestAccountChallenges } from '@/infra/database/schema';

import type { GuestChallengeKind } from './guestAccount.constant';

export type GuestChallengeRow = typeof guestAccountChallenges.$inferSelect;
export type IssueGuestChallengeParams = {
  readonly tenantId: string; readonly guestId: string; readonly kind: GuestChallengeKind; readonly secretHash: string; readonly target: string; readonly expiresAt: Date; readonly now: Date;
};

// Only the hash is stored; a new challenge of the same kind replaces the pending one (same rules as the SDK user-module account_challenges).
export class GuestChallengesService {
  constructor(private readonly database: Database) {}

  async issue(params: IssueGuestChallengeParams): Promise<GuestChallengeRow> {
    return this.database.transaction(async (transaction) => {
      await transaction.update(guestAccountChallenges).set({ consumedAt: params.now })
        .where(and(eq(guestAccountChallenges.guestId, params.guestId), eq(guestAccountChallenges.kind, params.kind), isNull(guestAccountChallenges.consumedAt)));
      const [row] = await transaction.insert(guestAccountChallenges).values({
        tenantId: params.tenantId, guestId: params.guestId, kind: params.kind, secretHash: params.secretHash, target: params.target, expiresAt: params.expiresAt, createdAt: params.now,
      }).returning();
      if (!row) throw new Error('challenge was not saved');
      return row;
    });
  }

  // Atomic: validity lives in the UPDATE, so two clicks on the same link never both resolve.
  async consumeBySecret(params: { readonly tenantId: string; readonly kind: GuestChallengeKind; readonly secretHash: string; readonly now: Date }): Promise<GuestChallengeRow | undefined> {
    const [row] = await this.database.update(guestAccountChallenges).set({ consumedAt: params.now })
      .where(and(
        eq(guestAccountChallenges.tenantId, params.tenantId), eq(guestAccountChallenges.kind, params.kind), eq(guestAccountChallenges.secretHash, params.secretHash),
        isNull(guestAccountChallenges.consumedAt), gt(guestAccountChallenges.expiresAt, params.now),
      )).returning();
    return row;
  }

  async findLatest(params: { readonly guestId: string; readonly kind: GuestChallengeKind }): Promise<GuestChallengeRow | undefined> {
    const [row] = await this.database.select().from(guestAccountChallenges)
      .where(and(eq(guestAccountChallenges.guestId, params.guestId), eq(guestAccountChallenges.kind, params.kind))).orderBy(desc(guestAccountChallenges.createdAt)).limit(1);
    return row;
  }

  async registerAttempt(id: string): Promise<number | undefined> {
    const [row] = await this.database.update(guestAccountChallenges).set({ attempts: sql`${guestAccountChallenges.attempts} + 1` })
      .where(and(eq(guestAccountChallenges.id, id), isNull(guestAccountChallenges.consumedAt))).returning({ attempts: guestAccountChallenges.attempts });
    return row?.attempts;
  }

  // Atomic: only the first caller marks (and then asks); the next ones get false.
  async markAsked(params: { readonly id: string; readonly now: Date }): Promise<boolean> {
    const rows = await this.database.update(guestAccountChallenges).set({ askedAt: params.now })
      .where(and(eq(guestAccountChallenges.id, params.id), isNull(guestAccountChallenges.askedAt), isNull(guestAccountChallenges.consumedAt))).returning({ id: guestAccountChallenges.id });
    return rows.length === 1;
  }

  async consume(params: { readonly id: string; readonly now: Date }): Promise<boolean> {
    const rows = await this.database.update(guestAccountChallenges).set({ consumedAt: params.now })
      .where(and(eq(guestAccountChallenges.id, params.id), isNull(guestAccountChallenges.consumedAt))).returning({ id: guestAccountChallenges.id });
    return rows.length === 1;
  }
}
