// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { randomBytes } from 'node:crypto';

import { and, eq, gt, isNull, or } from 'drizzle-orm';

import type { Database, DatabaseExecutor } from '@/infra/database/connection';
import { reservationClaimTokens, reservations } from '@/infra/database/schema';
import { buildPaymentLinkToken } from '@/modules/payments/paymentStatusToken';
import { joinSitePath } from '@/modules/site/sitePath';
import { hashToken } from '@/modules/staff/shared/tokens';
import { NotFoundError, ReservationAlreadyLinkedError } from '@/shared/errors/AppError';

export const CLAIM_TOKEN_TTL_DAYS = 30;
const CLAIM_TOKEN_BYTES = 32;
export const CLAIM_PAGE_PATH = '/conta';
export const PAYMENT_PAGE_PATH = '/pagar';
export const CLAIM_CHANNEL = { WHATSAPP: 'whatsapp', EMAIL: 'email' } as const;
export type ClaimChannel = (typeof CLAIM_CHANNEL)[keyof typeof CLAIM_CHANNEL];
export type AccountLinkMode = 'create' | 'enter';
const MODE_VALUE: Readonly<Record<AccountLinkMode, string>> = { create: 'criar', enter: 'entrar' };
const CLAIM_QUERY_PARAMETER = 'vincular';
const EMAIL_QUERY_PARAMETER = 'email';
const MODE_QUERY_PARAMETER = 'modo';
const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;

// The token proves the holder received the WhatsApp message; a phone typed at sign-up proves nothing.
export class ReservationClaimsService {
  // `paymentLinkSecret` signs the pay links (the app's JWT secret); without it no pay link is made and callers fall back to the guest area.
  constructor(private readonly database: Database, private readonly publicBaseUrl: string, private readonly siteBasePath: string, private readonly paymentLinkSecret = '') {}

  // The link that opens the payment screen of one reservation with no login and no sign-up: a signed token for that reservation only, valid until its deadline to pay.
  // undefined when there is nothing to pay (no deadline, already past) or no secret.
  buildPaymentLink(params: { readonly reservationId: string; readonly code: string; readonly holdExpiresAt: Date | null | undefined; readonly now?: Date }): string | undefined {
    if (this.paymentLinkSecret === '' || !params.holdExpiresAt) return undefined;
    const token = buildPaymentLinkToken({ secret: this.paymentLinkSecret, reservationId: params.reservationId, holdExpiresAt: params.holdExpiresAt, ...(params.now ? { now: params.now } : {}) });
    if (token === undefined) return undefined;
    const query = new URLSearchParams({ reserva: params.code, t: token });
    return `${this.publicBaseUrl.replace(/\/$/, '')}${joinSitePath({ basePath: this.siteBasePath, path: PAYMENT_PAGE_PATH })}?${query.toString()}`;
  }

  async issue(params: { readonly tenantId: string; readonly reservationId: string; readonly channel?: ClaimChannel }): Promise<string> {
    const channel = params.channel ?? CLAIM_CHANNEL.WHATSAPP;
    // Hex, not base64url: a `_` in the link pairs up as WhatsApp italics and the displayed link no longer matches the token.
    const token = randomBytes(CLAIM_TOKEN_BYTES).toString('hex');
    await this.database.transaction(async (transaction) => {
      // E-mail links stay valid side by side (the receipt and the order e-mail each carry theirs); a WhatsApp link replaces the older WhatsApp ones.
      if (channel === CLAIM_CHANNEL.WHATSAPP) await this.invalidatePending({ reservationId: params.reservationId, channel, executor: transaction });
      await transaction.insert(reservationClaimTokens).values({
        tenantId: params.tenantId, reservationId: params.reservationId, tokenHash: hashToken(token), channel,
        expiresAt: new Date(Date.now() + CLAIM_TOKEN_TTL_DAYS * MILLISECONDS_PER_DAY),
      });
    });
    return token;
  }

  // A newer link replaces the older ones, and a cancelled or refused reservation must not be claimable.
  async invalidatePending(params: { readonly reservationId: string; readonly channel?: ClaimChannel; readonly executor?: DatabaseExecutor }): Promise<void> {
    await (params.executor ?? this.database).update(reservationClaimTokens).set({ usedAt: new Date() })
      .where(and(
        eq(reservationClaimTokens.reservationId, params.reservationId), isNull(reservationClaimTokens.usedAt),
        ...(params.channel ? [eq(reservationClaimTokens.channel, params.channel)] : []),
      ));
  }

  // The guest area itself, for whoever already has an account (no token to spend).
  buildAccountPageLink(): string {
    return `${this.publicBaseUrl.replace(/\/$/, '')}${joinSitePath({ basePath: this.siteBasePath, path: CLAIM_PAGE_PATH })}`;
  }

  buildLink(token: string): string {
    return `${this.publicBaseUrl.replace(/\/$/, '')}${joinSitePath({ basePath: this.siteBasePath, path: CLAIM_PAGE_PATH })}?${CLAIM_QUERY_PARAMETER}=${token}`;
  }

  // The e-mail button: the claim token when there is a reservation to link, and the address and the mode so the site opens sign-up (or login) ready.
  // The site reads these from memory and removes them from the address bar, like the token.
  buildAccountLink(params: { readonly token?: string | undefined; readonly email: string; readonly mode: AccountLinkMode }): string {
    const query = new URLSearchParams();
    if (params.token) query.set(CLAIM_QUERY_PARAMETER, params.token);
    query.set(EMAIL_QUERY_PARAMETER, params.email);
    query.set(MODE_QUERY_PARAMETER, MODE_VALUE[params.mode]);
    return `${this.publicBaseUrl.replace(/\/$/, '')}${joinSitePath({ basePath: this.siteBasePath, path: CLAIM_PAGE_PATH })}?${query.toString()}`;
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
