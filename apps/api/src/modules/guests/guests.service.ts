// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq, gt, isNotNull, isNull } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { guestAccounts, guestSessions, reservations } from '@/infra/database/schema';
import type { GuestPrincipal } from '@/infra/http/http.types';
import type { GuestPaymentOutcome } from '@/modules/payments/reservationCharge.constant';
import type { ReservationsService } from '@/modules/reservations/reservations.service';
import { RESERVATION_STATUS_DESCRIPTION, RESERVATION_STATUS_LABEL, type ReservationRow, type ReservationStatus } from '@/modules/reservations/reservation.types';
import { AUDIT_ACTION, AUDIT_ACTOR, recordAudit } from '@/modules/staff/shared/audit';
import { generateOpaqueToken, hashToken } from '@/modules/staff/shared/tokens';
import { LOCKOUT_SCOPE, LoginLockoutService, type LockoutSubject } from '@/modules/security/loginLockout.service';
import { SECURITY_AUDIT_ACTION, recordSecurityEvent } from '@/modules/security/securityAudit';
import { maskPhone } from '@/shared/logging/redact';
import { NotFoundError, RateLimitedError, ValidationError } from '@/shared/errors/AppError';
import { maskCpfFromLastDigits, normalizeCpf } from '@/shared/text/cpf';
import { isUniqueViolationOf } from '@/shared/text/publicCode';
import { DEFAULT_SITE_LOCALE, type SiteLocale } from '@/shared/i18n/siteLocales';

import { GuestCredentialsError, GuestIdentityConflictError } from './guests.errors';
import { canonicalGuestPhone, hashGuestCpf, hashGuestPerson, isSameDigest, lastCpfDigits } from './guestIdentity';

export const GUEST_EMAIL_UNIQUE_CONSTRAINT = 'guest_accounts_tenant_email_unique';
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
};

export type GuestReservationView = {
  readonly code: string;
  readonly kind: string;
  readonly packageId: string | null;
  readonly packageName: string | null;
  readonly checkIn: string;
  readonly checkOut: string | null;
  readonly guests: number;
  readonly adults: number;
  readonly children: number;
  readonly childrenAges: readonly number[];
  readonly childrenMonths: readonly (number | null)[];
  readonly cribsNeeded: number;
  readonly reservedTime: string | null;
  readonly status: ReservationStatus;
  readonly statusLabel: string;
  readonly statusDescription: string;
  // Company bookings ask a document (and a mobile phone for adults) of every companion.
  readonly billingKind: 'person' | 'company';
  readonly companyTradeName: string | null;
  // The guest opted in to personalised offers on this booking (the guest area then lists the suggestions the owner allowed).
  readonly hasOffersConsent: boolean;
  // Set only for a prepaid hold (chosen payment method, deadline); null on the old path (request, team confirms): the journey diagram follows it.
  readonly paymentMethod: 'pix' | 'card' | 'boleto' | null;
  readonly holdExpiresAt: string | null;
  // The money of a prepaid hold that is waiting or already confirmed: `received`, or `issue` (refunded or contested, none standing); null when nothing was paid. Lets the diagram stay truthful.
  readonly paymentOutcome: GuestPaymentOutcome | null;
  readonly createdAt: string;
};

const OUTCOME_STATUSES: readonly string[] = ['payment_confirming', 'confirmed'];

function guestPaymentMethodOf(method: string | null): 'pix' | 'card' | 'boleto' | null {
  return method === 'pix' || method === 'card' || method === 'boleto' ? method : null;
}

export type GuestIdentityParams = { readonly tenantId: string; readonly phone: string; readonly cpf: string; readonly ip?: string | undefined };
export type EnsureGuestParams = GuestIdentityParams & { readonly name: string; readonly email?: string | null; readonly locale?: SiteLocale | undefined };

export type GuestRow = typeof guestAccounts.$inferSelect;
export type ResolvedIdentity = { readonly phone: string | undefined; readonly cpfDigits: string; readonly subject: LockoutSubject; readonly cpfHash: string };

export class GuestsService {
  // Set by the composition root so a new site account also becomes a customer.
  onAccountCreated: ((account: GuestRow) => void) | undefined;
  // Set by the composition root: reads the charges of one of the guest's own reservations (without it the list simply carries no outcome).
  paymentOutcomeOf: ((row: ReservationRow) => Promise<GuestPaymentOutcome | null>) | undefined;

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
      return { guest: toGuestMe(await this.followSiteLanguage({ row: existing, locale: params.locale })), isNew: false };
    }
    try {
      const [row] = await this.database.insert(guestAccounts).values({
        tenantId: params.tenantId, name: params.name.trim(), email: params.email?.trim().toLowerCase() || null, phone: identity.phone,
        cpfHash: identity.cpfHash, cpfLastDigits: lastCpfDigits(identity.cpfDigits), cpfPersonHash: hashGuestPerson({ pepper: this.pepper, cpfDigits: identity.cpfDigits }), locale: params.locale ?? DEFAULT_SITE_LOCALE,
      }).returning();
      if (!row) throw new NotFoundError('Conta');
      this.onAccountCreated?.(row);
      return { guest: toGuestMe(row), isNew: true };
    } catch (error) {
      // The e-mail is unique per company: it answers like the phone/CPF conflict so the reply does not tell the two apart.
      if (isUniqueViolationOf(error, GUEST_EMAIL_UNIQUE_CONSTRAINT)) throw new GuestIdentityConflictError();
      if (!isUniqueViolationOf(error, GUEST_PHONE_UNIQUE_CONSTRAINT)) throw error;
      const raced = await this.findByPhone(params.tenantId, identity.phone);
      if (!raced) throw error;
      await this.assertCpfMatches({ row: raced, identity, ip: params.ip });
      return { guest: toGuestMe(await this.followSiteLanguage({ row: raced, locale: params.locale })), isNew: false };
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
    const outcomes = await Promise.all(rows.map((row) => this.paymentOutcomeOfRow(row)));
    return rows.map((row, index) => {
      const status = row.status as ReservationStatus;
      return {
        code: row.code, kind: row.kind, packageId: row.packageId, packageName: row.packageName, checkIn: row.checkIn, checkOut: row.checkOut,
        guests: row.guests, adults: row.adults, children: row.children, childrenAges: row.childrenAges, childrenMonths: row.childrenMonths, cribsNeeded: row.cribsNeeded, reservedTime: row.reservedTime, status, statusLabel: RESERVATION_STATUS_LABEL[status], statusDescription: RESERVATION_STATUS_DESCRIPTION[status],
        billingKind: row.billingKind === 'company' ? 'company' : 'person', companyTradeName: row.billingKind === 'company' ? row.billingTradeName : null, hasOffersConsent: row.offersConsentAt !== null, paymentMethod: guestPaymentMethodOf(row.paymentMethod), holdExpiresAt: row.holdExpiresAt?.toISOString() ?? null, paymentOutcome: outcomes[index] ?? null, createdAt: row.createdAt.toISOString(),
      };
    });
  }

  // A secondary detail of the list: a failed read leaves the reservation without it, never breaks the list.
  private async paymentOutcomeOfRow(row: ReservationRow): Promise<GuestPaymentOutcome | null> {
    if (this.paymentOutcomeOf === undefined || row.paymentMethod === null || !OUTCOME_STATUSES.includes(row.status)) return null;
    return this.paymentOutcomeOf(row).catch(() => null);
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
  return { id: row.id, name: row.name, email: row.email, emailVerified: row.emailVerifiedAt !== null, phoneVerified: row.phoneVerifiedAt !== null, isActivated: row.emailVerifiedAt !== null && row.phoneVerifiedAt !== null, hasPassword: row.passwordHash !== null, phone: row.phone, cpfMasked: row.cpfLastDigits ? maskCpfFromLastDigits(row.cpfLastDigits) : null, offersConsent: row.offersConsentAt !== null };
}
