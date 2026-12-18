// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq, gt, isNotNull, isNull } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { guestAccounts, guestSessions, reservations } from '@/infra/database/schema';
import type { GuestPrincipal } from '@/infra/http/http.types';
import type { GuestPaymentOutcomes } from '@/modules/payments/guestPaymentOutcomes';
import type { ReservationsService } from '@/modules/reservations/reservations.service';
import type { ReservationRow } from '@/modules/reservations/reservation.types';
import { AUDIT_ACTION, AUDIT_ACTOR, recordAudit } from '@/modules/staff/shared/audit';
import { generateOpaqueToken, hashToken } from '@/modules/staff/shared/tokens';
import { LOCKOUT_SCOPE, LoginLockoutService, type LockoutSubject } from '@/modules/security/loginLockout.service';
import { SECURITY_AUDIT_ACTION, recordSecurityEvent } from '@/modules/security/securityAudit';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';
import { maskPhone } from '@/shared/logging/redact';
import { NotFoundError, RateLimitedError, ValidationError } from '@/shared/errors/AppError';
import { maskCpfFromLastDigits, normalizeCpf } from '@/shared/text/cpf';
import { isUniqueViolationOf } from '@/shared/text/publicCode';
import { DEFAULT_SITE_LOCALE, type SiteLocale } from '@/shared/i18n/siteLocales';

import { GuestCredentialsError, GuestIdentityConflictError } from './guests.errors';
import { toGuestReservationView, type GuestReservationView } from './guestReservationView';
import { canonicalGuestPhone, hashGuestCpf, hashGuestPerson, isSameDigest, lastCpfDigits } from './guestIdentity';

export const GUEST_EMAIL_UNIQUE_CONSTRAINT = 'guest_accounts_tenant_email_unique';
const logger = createLogger('guests');

export const GUEST_PHONE_UNIQUE_CONSTRAINT = 'guest_accounts_tenant_phone_cpf_unique';
export const GUEST_SESSION_COOKIE = 'reservada_guest';
export const GUEST_SESSION_COOKIE_PATH = '/v1/public';
export const GUEST_SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;

export type GuestMe = {
  readonly id: string;
  readonly name: string;
  readonly email: string | null;
  readonly emailVerified: boolean;
  readonly phoneVerified: boolean;
  // Both e-mail and phone proven.
  readonly isActivated: boolean;
  readonly hasPassword: boolean;
  readonly phone: string;
  readonly cpfMasked: string | null;
  // Agreed to personalised offers (a separate consent from the privacy one); revocable in the profile.
  readonly offersConsent: boolean;
  // Id of the profile photo (only a cache-buster: the file is read from the guest-only photo route); null = no photo.
  readonly photoVersion: string | null;
};

export type GuestIdentityParams = { readonly tenantId: string; readonly phone: string; readonly cpf: string; readonly ip?: string | undefined };
export type EnsureGuestParams = GuestIdentityParams & { readonly name: string; readonly email?: string | null; readonly locale?: SiteLocale | undefined };

export type GuestRow = typeof guestAccounts.$inferSelect;
export type ResolvedIdentity = { readonly phone: string | undefined; readonly cpfDigits: string; readonly subject: LockoutSubject; readonly cpfHash: string };

export class GuestsService {
  // Set by the composition root so a new site account also becomes a customer.
  onAccountCreated: ((account: GuestRow) => void) | undefined;
  // Set by the composition root: reads the charges of the guest's own reservations in one query (without it the list simply carries no outcome).
  paymentOutcomesOf: ((rows: readonly ReservationRow[]) => Promise<GuestPaymentOutcomes>) | undefined;
  // Set by the composition root: a CPF that just matched the account's identity hash (reservation or sign-up) goes to the fiscal document. Best effort: never blocks the guest.
  onOrderCpfTyped: ((params: { readonly tenantId: string; readonly reservationId: string; readonly cpfDigits: string }) => Promise<void>) | undefined;
  onCpfVerified: ((params: { readonly tenantId: string; readonly guestAccountId: string; readonly cpfDigits: string; readonly isTypedOnOrder?: boolean }) => Promise<void>) | undefined;

  // Counts failures per tenant+phone whether or not the account exists, so a lock never reveals an account; persisted, so a deploy never resets it.
  readonly lockout: LoginLockoutService;
  private readonly unknownAccountDigest: string;

  constructor(private readonly database: Database, private readonly reservationsService: ReservationsService, private readonly pepper: string) {
    this.lockout = new LoginLockoutService(database, pepper);
    this.unknownAccountDigest = hashGuestCpf({ pepper, phone: 'unknown', cpfDigits: 'unknown' });
  }

  // Creates the account on first contact (reservation or sign-up); an existing phone must come with the same CPF. It never signs anyone in: the session comes only from the password.
  async linkAccount(params: EnsureGuestParams): Promise<{ guest: GuestMe; isNew: boolean }> {
    const identity = this.resolveIdentity(params);
    if (!identity.phone) throw new ValidationError('Telefone inválido. Use DDD + número, ex.: (00) 99999-0000');
    await this.lockout.assertNotLocked(identity.subject);
    const existing = await this.findByPhone(params.tenantId, identity.phone);
    if (existing) {
      await this.assertCpfMatches({ row: existing, identity, ip: params.ip });
      await this.cpfVerified({ tenantId: params.tenantId, guestAccountId: existing.id, cpfDigits: identity.cpfDigits });
      return { guest: toGuestMe(await this.followSiteLanguage({ row: existing, locale: params.locale })), isNew: false };
    }
    try {
      const [row] = await this.database.insert(guestAccounts).values({
        tenantId: params.tenantId, name: params.name.trim(), email: params.email?.trim().toLowerCase() || null, phone: identity.phone,
        cpfHash: identity.cpfHash, cpfLastDigits: lastCpfDigits(identity.cpfDigits), cpfPersonHash: hashGuestPerson({ pepper: this.pepper, cpfDigits: identity.cpfDigits }), locale: params.locale ?? DEFAULT_SITE_LOCALE,
      }).returning();
      if (!row) throw new NotFoundError('Conta');
      this.onAccountCreated?.(row);
      await this.cpfVerified({ tenantId: params.tenantId, guestAccountId: row.id, cpfDigits: identity.cpfDigits });
      return { guest: toGuestMe(row), isNew: true };
    } catch (error) {
      // The e-mail is unique per company: it answers like the phone/CPF conflict so the reply does not tell the two apart.
      if (isUniqueViolationOf(error, GUEST_EMAIL_UNIQUE_CONSTRAINT)) throw new GuestIdentityConflictError();
      if (!isUniqueViolationOf(error, GUEST_PHONE_UNIQUE_CONSTRAINT)) throw error;
      const raced = await this.findByPhone(params.tenantId, identity.phone);
      if (!raced) throw error;
      await this.assertCpfMatches({ row: raced, identity, ip: params.ip });
      await this.cpfVerified({ tenantId: params.tenantId, guestAccountId: raced.id, cpfDigits: identity.cpfDigits });
      return { guest: toGuestMe(await this.followSiteLanguage({ row: raced, locale: params.locale })), isNew: false };
    }
  }

  // The CPF typed on the order is the one the guest wants on the note: kept for the account (first one wins), whether the guest is signed in or not.
  async offerFiscalCpf(params: { readonly tenantId: string; readonly guestAccountId: string; readonly cpf: string }): Promise<void> {
    await this.cpfVerified({ tenantId: params.tenantId, guestAccountId: params.guestAccountId, cpfDigits: params.cpf, isTypedOnOrder: true });
  }

  // The CPF typed on this order goes on this order's note, whatever CPF the account has.
  async rememberOrderCpf(params: { readonly tenantId: string; readonly reservationId: string; readonly cpf: string }): Promise<void> {
    try {
      await this.onOrderCpfTyped?.({ tenantId: params.tenantId, reservationId: params.reservationId, cpfDigits: params.cpf });
    } catch (error: unknown) {
      logger.warn('order cpf not kept', { reservationId: params.reservationId, error: describeError(error) });
    }
  }

  private async cpfVerified(params: { readonly tenantId: string; readonly guestAccountId: string; readonly cpfDigits: string; readonly isTypedOnOrder?: boolean }): Promise<void> {
    try {
      await this.onCpfVerified?.(params);
    } catch (error: unknown) {
      // Never the CPF in the log; the invoice simply waits for the CPF in "Minha conta".
      logger.warn('fiscal document not kept', { guestAccountId: params.guestAccountId, error: describeError(error) });
    }
  }

  async logout(sessionToken: string | undefined): Promise<void> {
    if (!sessionToken) return;
    await this.database.delete(guestSessions).where(eq(guestSessions.tokenHash, hashToken(sessionToken)));
  }

  async authenticate(sessionToken: string | undefined): Promise<GuestPrincipal | undefined> {
    if (!sessionToken) return undefined;
    const [row] = await this.database.select({ guestId: guestAccounts.id, tenantId: guestAccounts.tenantId })
      .from(guestSessions).innerJoin(guestAccounts, eq(guestAccounts.id, guestSessions.guestId))
      .where(and(eq(guestSessions.tokenHash, hashToken(sessionToken)), gt(guestSessions.expiresAt, new Date())));
    return row;
  }

  async me(principal: GuestPrincipal): Promise<GuestMe> {
    const [row] = await this.database.select().from(guestAccounts)
      .where(and(eq(guestAccounts.tenantId, principal.tenantId), eq(guestAccounts.id, principal.guestId)));
    if (!row) throw new NotFoundError('Conta');
    return toGuestMe(row);
  }

  async listReservations(principal: GuestPrincipal): Promise<GuestReservationView[]> {
    const rows = await this.reservationsService.listForGuest({ tenantId: principal.tenantId, guestAccountId: principal.guestId });
    const outcomes = (await this.paymentOutcomesOf?.(rows)) ?? new Map();
    return rows.map((row) => toGuestReservationView({ row, paymentOutcome: outcomes.get(row.id) ?? null }));
  }

  // Opting in stamps the account and every booking of it that has none; revoking clears all of them (the guest never sees offers again until opting in).
  async setOffersConsent(params: { readonly principal: GuestPrincipal; readonly isAccepted: boolean; readonly ip: string | undefined }): Promise<GuestMe> {
    const { principal } = params;
    const stamp = params.isAccepted ? new Date() : null;
    await this.database.transaction(async (transaction) => {
      await transaction.update(guestAccounts).set({ offersConsentAt: stamp }).where(and(eq(guestAccounts.tenantId, principal.tenantId), eq(guestAccounts.id, principal.guestId)));
      const owned = and(eq(reservations.tenantId, principal.tenantId), eq(reservations.guestAccountId, principal.guestId));
      await transaction.update(reservations).set({ offersConsentAt: stamp }).where(params.isAccepted ? and(owned, isNull(reservations.offersConsentAt)) : owned);
      await recordAudit({
        executor: transaction, tenantId: principal.tenantId, actorId: principal.guestId, actorKind: AUDIT_ACTOR.GUEST, ip: params.ip,
        action: AUDIT_ACTION.GUEST_OFFERS_CONSENT_CHANGED, targetKind: 'guest_account', targetId: principal.guestId, metadata: { isAccepted: params.isAccepted },
      });
    });
    return this.me(principal);
  }

  resolveIdentity(params: GuestIdentityParams): ResolvedIdentity {
    const phone = canonicalGuestPhone(params.phone);
    const cpfDigits = normalizeCpf(params.cpf);
    const subject: LockoutSubject = { tenantId: params.tenantId, scope: LOCKOUT_SCOPE.GUEST, identifier: phone ?? params.phone.replace(/\D/g, '') };
    return { phone, cpfDigits, subject, cpfHash: phone ? hashGuestCpf({ pepper: this.pepper, phone, cpfDigits }) : this.unknownAccountDigest };
  }

  matches(row: GuestRow, identity: { readonly cpfHash: string }): boolean {
    return isSameDigest(identity.cpfHash, row.cpfHash ?? this.unknownAccountDigest) && row.cpfHash !== null;
  }

  // The account's e-mails follow the language the guest last used on the site.
  async followSiteLanguage(params: { readonly row: GuestRow; readonly locale: SiteLocale | undefined }): Promise<GuestRow> {
    if (!params.locale || params.locale === params.row.locale) return params.row;
    const [updated] = await this.database.update(guestAccounts).set({ locale: params.locale }).where(eq(guestAccounts.id, params.row.id)).returning();
    return updated ?? params.row;
  }

  async findByPhone(tenantId: string, phone: string): Promise<GuestRow | undefined> {
    const [row] = await this.database.select().from(guestAccounts)
      .where(and(eq(guestAccounts.tenantId, tenantId), eq(guestAccounts.phone, phone), isNotNull(guestAccounts.cpfHash)));
    return row;
  }

  async assertCpfMatches(params: { readonly row: GuestRow; readonly identity: ResolvedIdentity; readonly ip: string | undefined }): Promise<void> {
    const { row, identity } = params;
    if (this.matches(row, identity)) {
      await this.lockout.clear(identity.subject);
      return;
    }
    await this.registerFailure({ identity, row, ip: params.ip }).catch((error: unknown) => {
      if (error instanceof RateLimitedError) throw error;
    });
    throw new GuestIdentityConflictError();
  }

  // Unknown phone and wrong CPF run the same steps and answer the same, so neither the reply nor the work tells them apart.
  async registerFailure(params: { readonly identity: ResolvedIdentity; readonly row: GuestRow | undefined; readonly ip: string | undefined }): Promise<never> {
    const { identity, row, ip } = params;
    const { tenantId } = identity.subject;
    const target = { targetKind: row ? 'guest' : 'guest_phone', targetId: row ? row.id : maskPhone(identity.subject.identifier) };
    const outcome = await this.lockout.registerFailure(identity.subject);
    await recordSecurityEvent({
      executor: this.database, tenantId, actorKind: 'guest', ip, ...target,
      action: outcome.hasJustLocked ? SECURITY_AUDIT_ACTION.GUEST_LOCKED : SECURITY_AUDIT_ACTION.GUEST_LOGIN_FAILED,
      metadata: outcome.hasJustLocked ? { lockLevel: outcome.lockLevel, lockedUntil: outcome.lockedUntil?.toISOString() } : {},
    });
    if (outcome.hasJustLocked && outcome.lockedUntil) throw new RateLimitedError(Math.ceil((outcome.lockedUntil.getTime() - Date.now()) / 1000));
    throw new GuestCredentialsError();
  }

  async openSession(guestId: string): Promise<string> {
    const sessionToken = generateOpaqueToken();
    await this.database.insert(guestSessions).values({
      guestId, tokenHash: hashToken(sessionToken), expiresAt: new Date(Date.now() + GUEST_SESSION_TTL_SECONDS * 1000),
    });
    return sessionToken;
  }
}

export function toGuestMe(row: GuestRow): GuestMe {
  return { id: row.id, name: row.name, email: row.email, emailVerified: row.emailVerifiedAt !== null, phoneVerified: row.phoneVerifiedAt !== null, isActivated: row.emailVerifiedAt !== null && row.phoneVerifiedAt !== null, hasPassword: row.passwordHash !== null, phone: row.phone, cpfMasked: row.cpfLastDigits ? maskCpfFromLastDigits(row.cpfLastDigits) : null, offersConsent: row.offersConsentAt !== null, photoVersion: row.photoMediaId };
}
