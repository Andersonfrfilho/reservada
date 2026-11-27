// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq, gt, isNotNull } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { guestAccounts, guestSessions } from '@/infra/database/schema';
import type { GuestPrincipal } from '@/infra/http/http.types';
import type { ReservationsService } from '@/modules/reservations/reservations.service';
import { RESERVATION_STATUS_LABEL, type ReservationStatus } from '@/modules/reservations/reservation.types';
import { generateOpaqueToken, hashToken } from '@/modules/staff/shared/tokens';
import { LOCKOUT_SCOPE, LoginLockoutService, type LockoutSubject } from '@/modules/security/loginLockout.service';
import { SECURITY_AUDIT_ACTION, recordSecurityEvent } from '@/modules/security/securityAudit';
import { maskPhone } from '@/shared/logging/redact';
import { NotFoundError, RateLimitedError, ValidationError } from '@/shared/errors/AppError';
import { maskCpfFromLastDigits, normalizeCpf } from '@/shared/text/cpf';
import { isUniqueViolation } from '@/shared/text/publicCode';

import { GuestCredentialsError, GuestIdentityConflictError } from './guests.errors';
import { canonicalGuestPhone, hashGuestCpf, isSameDigest, lastCpfDigits } from './guestIdentity';

export const GUEST_SESSION_COOKIE = 'reservada_guest';
export const GUEST_SESSION_COOKIE_PATH = '/v1/public';
export const GUEST_SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;

export type GuestMe = {
  readonly id: string;
  readonly name: string;
  readonly email: string | null;
  readonly phone: string;
  readonly cpfMasked: string | null;
};

export type GuestReservationView = {
  readonly code: string;
  readonly kind: string;
  readonly packageName: string | null;
  readonly checkIn: string;
  readonly checkOut: string | null;
  readonly guests: number;
  readonly reservedTime: string | null;
  readonly status: ReservationStatus;
  readonly statusLabel: string;
  readonly createdAt: string;
};

export type GuestIdentityParams = { readonly tenantId: string; readonly phone: string; readonly cpf: string; readonly ip?: string | undefined };
export type EnsureGuestParams = GuestIdentityParams & { readonly name: string; readonly email?: string | null };

type GuestRow = typeof guestAccounts.$inferSelect;
type GuestSession = { guest: GuestMe; sessionToken: string; isNew: boolean };
type ResolvedIdentity = { readonly phone: string | undefined; readonly cpfDigits: string; readonly subject: LockoutSubject; readonly cpfHash: string };

export class GuestsService {
  // Set by the composition root so a new site account also becomes a customer.
  onAccountCreated: ((account: GuestRow) => void) | undefined;

  // Counts failures per tenant+phone whether or not the account exists, so a lock never reveals an account; persisted, so a deploy never resets it.
  private readonly lockout: LoginLockoutService;
  private readonly unknownAccountDigest: string;

  constructor(private readonly database: Database, private readonly reservationsService: ReservationsService, private readonly pepper: string) {
    this.lockout = new LoginLockoutService(database, pepper);
    this.unknownAccountDigest = hashGuestCpf({ pepper, phone: 'unknown', cpfDigits: 'unknown' });
  }

  // Phone + CPF login: read access only; the session proves nothing beyond owning both values.
  async login(params: GuestIdentityParams): Promise<GuestSession> {
    const identity = this.resolveIdentity(params);
    await this.lockout.assertNotLocked(identity.subject);
    const row = identity.phone ? await this.findByPhone(params.tenantId, identity.phone) : undefined;
    if (!row || !this.matches(row, identity)) return this.registerFailure({ identity, row, ip: params.ip });
    await this.lockout.clear(identity.subject);
    return { guest: toGuestMe(row), sessionToken: await this.openSession(row.id), isNew: false };
  }

  // Creates the account on first contact (reservation or sign-up); an existing phone must come with the same CPF.
  async ensureAccount(params: EnsureGuestParams): Promise<GuestSession> {
    const identity = this.resolveIdentity(params);
    if (!identity.phone) throw new ValidationError('Telefone inválido. Use DDD + número, ex.: (00) 99999-0000');
    await this.lockout.assertNotLocked(identity.subject);
    const existing = await this.findByPhone(params.tenantId, identity.phone);
    if (existing) return this.openExisting({ row: existing, identity, ip: params.ip });
    try {
      const [row] = await this.database.insert(guestAccounts).values({
        tenantId: params.tenantId, name: params.name.trim(), email: params.email?.trim().toLowerCase() || null, phone: identity.phone,
        cpfHash: identity.cpfHash, cpfLastDigits: lastCpfDigits(identity.cpfDigits),
      }).returning();
      if (!row) throw new NotFoundError('Conta');
      this.onAccountCreated?.(row);
      return { guest: toGuestMe(row), sessionToken: await this.openSession(row.id), isNew: true };
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      const raced = await this.findByPhone(params.tenantId, identity.phone);
      if (!raced) throw error;
      return this.openExisting({ row: raced, identity, ip: params.ip });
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
    return rows.map((row) => {
      const status = row.status as ReservationStatus;
      return {
        code: row.code, kind: row.kind, packageName: row.packageName, checkIn: row.checkIn, checkOut: row.checkOut,
        guests: row.guests, reservedTime: row.reservedTime, status, statusLabel: RESERVATION_STATUS_LABEL[status], createdAt: row.createdAt.toISOString(),
      };
    });
  }

  private resolveIdentity(params: GuestIdentityParams): ResolvedIdentity {
    const phone = canonicalGuestPhone(params.phone);
    const cpfDigits = normalizeCpf(params.cpf);
    const subject: LockoutSubject = { tenantId: params.tenantId, scope: LOCKOUT_SCOPE.GUEST, identifier: phone ?? params.phone.replace(/\D/g, '') };
    return { phone, cpfDigits, subject, cpfHash: phone ? hashGuestCpf({ pepper: this.pepper, phone, cpfDigits }) : this.unknownAccountDigest };
  }

  private matches(row: GuestRow, identity: { readonly cpfHash: string }): boolean {
    return isSameDigest(identity.cpfHash, row.cpfHash ?? this.unknownAccountDigest) && row.cpfHash !== null;
  }

  private async findByPhone(tenantId: string, phone: string): Promise<GuestRow | undefined> {
    const [row] = await this.database.select().from(guestAccounts)
      .where(and(eq(guestAccounts.tenantId, tenantId), eq(guestAccounts.phone, phone), isNotNull(guestAccounts.cpfHash)));
    return row;
  }

  private async openExisting(params: { readonly row: GuestRow; readonly identity: ResolvedIdentity; readonly ip: string | undefined }): Promise<GuestSession> {
    const { row, identity } = params;
    if (!this.matches(row, identity)) {
      await this.registerFailure({ identity, row, ip: params.ip }).catch((error: unknown) => {
        if (error instanceof RateLimitedError) throw error;
      });
      throw new GuestIdentityConflictError();
    }
    await this.lockout.clear(identity.subject);
    return { guest: toGuestMe(row), sessionToken: await this.openSession(row.id), isNew: false };
  }

  // Unknown phone and wrong CPF run the same steps and answer the same, so neither the reply nor the work tells them apart.
  private async registerFailure(params: { readonly identity: ResolvedIdentity; readonly row: GuestRow | undefined; readonly ip: string | undefined }): Promise<never> {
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

  private async openSession(guestId: string): Promise<string> {
    const sessionToken = generateOpaqueToken();
    await this.database.insert(guestSessions).values({
      guestId, tokenHash: hashToken(sessionToken), expiresAt: new Date(Date.now() + GUEST_SESSION_TTL_SECONDS * 1000),
    });
    return sessionToken;
  }
}

function toGuestMe(row: GuestRow): GuestMe {
  return { id: row.id, name: row.name, email: row.email, phone: row.phone, cpfMasked: row.cpfLastDigits ? maskCpfFromLastDigits(row.cpfLastDigits) : null };
}
