// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq, gt, inArray, isNull } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { authTokens } from '@/infra/database/schema';
import { generateOpaqueToken, hashToken } from '@/modules/staff/shared/tokens';

import type { AuthTokenKind } from './mail.constant';

export type IssueAuthTokenParams = { readonly tenantId: string; readonly kind: AuthTokenKind; readonly subjectId: string; readonly ttlSeconds: number };
export type ConsumeAuthTokenParams = { readonly tenantId: string; readonly kind: AuthTokenKind; readonly token: string };

// Only the hash is stored; a new link replaces the pending ones of the same kind, and a link works once.
export class AuthTokensService {
  constructor(private readonly database: Database) {}

  async issue(params: IssueAuthTokenParams): Promise<string> {
    const token = generateOpaqueToken();
    await this.database.transaction(async (transaction) => {
      await transaction.update(authTokens).set({ usedAt: new Date() })
        .where(and(eq(authTokens.subjectId, params.subjectId), eq(authTokens.kind, params.kind), isNull(authTokens.usedAt)));
      await transaction.insert(authTokens).values({
        tenantId: params.tenantId, kind: params.kind, subjectId: params.subjectId, tokenHash: hashToken(token),
        expiresAt: new Date(Date.now() + params.ttlSeconds * 1000),
      });
    });
    return token;
  }

  // Every open link of these kinds stops working (a new password link replaces the e-mail and WhatsApp ones alike).
  async invalidate(params: { readonly tenantId: string; readonly subjectId: string; readonly kinds: readonly AuthTokenKind[] }): Promise<void> {
    if (params.kinds.length === 0) return;
    await this.database.update(authTokens).set({ usedAt: new Date() })
      .where(and(eq(authTokens.tenantId, params.tenantId), eq(authTokens.subjectId, params.subjectId), inArray(authTokens.kind, [...params.kinds]), isNull(authTokens.usedAt)));
  }

  // Unknown, expired, used and other-tenant tokens answer the same: undefined.
  async consume(params: ConsumeAuthTokenParams): Promise<{ readonly subjectId: string } | undefined> {
    const [consumed] = await this.database.update(authTokens).set({ usedAt: new Date() })
      .where(and(
        eq(authTokens.tokenHash, hashToken(params.token)), eq(authTokens.tenantId, params.tenantId), eq(authTokens.kind, params.kind),
        isNull(authTokens.usedAt), gt(authTokens.expiresAt, new Date()),
      )).returning({ subjectId: authTokens.subjectId });
    return consumed;
  }
}
