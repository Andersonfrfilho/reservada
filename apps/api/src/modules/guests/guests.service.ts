// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq, gt, sql } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { guestAccounts, guestSessions } from '@/infra/database/schema';
import type { GuestPrincipal } from '@/infra/http/http.types';
import type { ReservationsService } from '@/modules/reservations/reservations.service';
import { RESERVATION_STATUS_LABEL, type ReservationStatus } from '@/modules/reservations/reservation.types';
import { AccountLockedError, EmailAlreadyUsedError, InvalidCredentialsError } from '@/modules/staff/shared/staff.errors';
import { generateOpaqueToken, hashToken } from '@/modules/staff/shared/tokens';
import { NotFoundError, ValidationError } from '@/shared/errors/AppError';
import { normalizePhone } from '@/shared/text/formatters';
import { isUniqueViolation } from '@/shared/text/publicCode';

export const GUEST_SESSION_COOKIE = 'reservada_guest';
export const GUEST_SESSION_COOKIE_PATH = '/v1/public';
export const GUEST_SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;
const MAX_FAILED_LOGINS = 5;
const LOCK_MINUTES = 15;
const DUMMY_PASSWORD_HASH = await Bun.password.hash('reservada-guest-timing-guard');

export type GuestMe = { readonly id: string; readonly name: string; readonly email: string; readonly phone: string };

export type GuestReservationView = {
  readonly code: string;
  readonly kind: string;
  readonly packageName: string | null;
  readonly checkIn: string;
  readonly checkOut: string | null;
  readonly guests: number;
  readonly status: ReservationStatus;
  readonly statusLabel: string;
  readonly createdAt: string;
};

export type RegisterGuestParams = {
  readonly tenantId: string;
  readonly name: string;
  readonly email: string;
  readonly phone: string;
  readonly password: string;
};

type GuestRow = typeof guestAccounts.$inferSelect;
type GuestSession = { guest: GuestMe; sessionToken: string };

export class GuestsService {
  constructor(private readonly database: Database, private readonly reservationsService: ReservationsService) {}

  async register(params: RegisterGuestParams): Promise<GuestSession> {
    const phone = normalizePhone(params.phone);
    if (!phone) throw new ValidationError('Telefone inválido. Use DDD + número, ex.: (35) 99999-0000');
    try {
      const [row] = await this.database.insert(guestAccounts).values({
        tenantId: params.tenantId, name: params.name.trim(), email: params.email.trim().toLowerCase(), phone,
        passwordHash: await Bun.password.hash(params.password),
      }).returning();
      if (!row) throw new NotFoundError('Conta');
      return { guest: toGuestMe(row), sessionToken: await this.openSession(row.id) };
    } catch (error) {
      if (isUniqueViolation(error)) throw new EmailAlreadyUsedError();
      throw error;
    }
  }

  async login(params: { readonly tenantId: string; readonly email: string; readonly password: string }): Promise<GuestSession> {
    const [row] = await this.database.select().from(guestAccounts)
      .where(and(eq(guestAccounts.tenantId, params.tenantId), eq(guestAccounts.email, params.email.trim().toLowerCase())));
    if (!row) {
      await Bun.password.verify(params.password, DUMMY_PASSWORD_HASH);
      throw new InvalidCredentialsError();
    }
    if (row.lockedUntil && row.lockedUntil.getTime() > Date.now()) {
      await Bun.password.verify(params.password, DUMMY_PASSWORD_HASH);
      throw new AccountLockedError(Math.ceil((row.lockedUntil.getTime() - Date.now()) / 60_000));
    }
    if (!(await Bun.password.verify(params.password, row.passwordHash))) return this.registerFailure(row);
    await this.database.update(guestAccounts).set({ failedLogins: 0, lockedUntil: null }).where(eq(guestAccounts.id, row.id));
    return { guest: toGuestMe(row), sessionToken: await this.openSession(row.id) };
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
        guests: row.guests, status, statusLabel: RESERVATION_STATUS_LABEL[status], createdAt: row.createdAt.toISOString(),
      };
    });
  }

  private async registerFailure(row: GuestRow): Promise<never> {
    const [updated] = await this.database.update(guestAccounts).set({
      failedLogins: sql`CASE WHEN ${guestAccounts.failedLogins} + 1 >= ${MAX_FAILED_LOGINS} THEN 0 ELSE ${guestAccounts.failedLogins} + 1 END`,
      lockedUntil: sql`CASE WHEN ${guestAccounts.failedLogins} + 1 >= ${MAX_FAILED_LOGINS} THEN now() + make_interval(mins => ${LOCK_MINUTES}) ELSE ${guestAccounts.lockedUntil} END`,
    }).where(eq(guestAccounts.id, row.id)).returning({ lockedUntil: guestAccounts.lockedUntil });
    const shouldLock = Boolean(updated?.lockedUntil && updated.lockedUntil.getTime() > Date.now());
    if (shouldLock) throw new AccountLockedError(LOCK_MINUTES);
    throw new InvalidCredentialsError();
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
  return { id: row.id, name: row.name, email: row.email, phone: row.phone };
}
