// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { randomBytes } from 'node:crypto';

import { and, eq, gt, isNull, or } from 'drizzle-orm';

import type { Database, DatabaseExecutor } from '@/infra/database/connection';
import { reservationClaimTokens, reservations } from '@/infra/database/schema';
import { joinSitePath } from '@/modules/site/sitePath';
import { hashToken } from '@/modules/staff/shared/tokens';
import { NotFoundError, ReservationAlreadyLinkedError } from '@/shared/errors/AppError';

export const CLAIM_TOKEN_TTL_DAYS = 30;
const CLAIM_TOKEN_BYTES = 32;
export const CLAIM_PAGE_PATH = '/conta';
const CLAIM_QUERY_PARAMETER = 'vincular';
const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;

// The token proves the holder received the WhatsApp message; a phone typed at sign-up proves nothing.
export class ReservationClaimsService {
  constructor(private readonly database: Database, private readonly publicBaseUrl: string, private readonly siteBasePath: string) {}

  async issue(params: { readonly tenantId: string; readonly reservationId: string }): Promise<string> {
    // Hex, not base64url: a `_` in the link pairs up as WhatsApp italics and the displayed link no longer matches the token.
    const token = randomBytes(CLAIM_TOKEN_BYTES).toString('hex');
    await this.database.transaction(async (transaction) => {
      await this.invalidatePending({ reservationId: params.reservationId, executor: transaction });
      await transaction.insert(reservationClaimTokens).values({
        tenantId: params.tenantId, reservationId: params.reservationId, tokenHash: hashToken(token),
        expiresAt: new Date(Date.now() + CLAIM_TOKEN_TTL_DAYS * MILLISECONDS_PER_DAY),
      });
    });
    return token;
  }

  // A newer link replaces the older ones, and a cancelled or refused reservation must not be claimable.
  async invalidatePending(params: { readonly reservationId: string; readonly executor?: DatabaseExecutor }): Promise<void> {
    await (params.executor ?? this.database).update(reservationClaimTokens).set({ usedAt: new Date() })
      .where(and(eq(reservationClaimTokens.reservationId, params.reservationId), isNull(reservationClaimTokens.usedAt)));
  }

  buildLink(token: string): string {
    return `${this.publicBaseUrl.replace(/\/$/, '')}${joinSitePath({ basePath: this.siteBasePath, path: CLAIM_PAGE_PATH })}?${CLAIM_QUERY_PARAMETER}=${token}`;
  }

  // Unknown, expired, used and other-tenant tokens are all the same 404; an already linked reservation rolls the use back.
  async claim(params: { readonly tenantId: string; readonly guestId: string; readonly token: string }): Promise<{ readonly code: string }> {
    return this.database.transaction(async (transaction) => {
      const [consumed] = await transaction.update(reservationClaimTokens).set({ usedAt: new Date() })
        .where(and(
          eq(reservationClaimTokens.tokenHash, hashToken(params.token)), eq(reservationClaimTokens.tenantId, params.tenantId),
          isNull(reservationClaimTokens.usedAt), gt(reservationClaimTokens.expiresAt, new Date()),
        )).returning({ reservationId: reservationClaimTokens.reservationId });
      if (!consumed) throw new NotFoundError('Link');
      const [linked] = await transaction.update(reservations).set({ guestAccountId: params.guestId })
        .where(and(
          eq(reservations.id, consumed.reservationId), eq(reservations.tenantId, params.tenantId),
          or(isNull(reservations.guestAccountId), eq(reservations.guestAccountId, params.guestId)),
        )).returning({ code: reservations.code });
      if (!linked) throw new ReservationAlreadyLinkedError();
      return linked;
    });
  }
}
