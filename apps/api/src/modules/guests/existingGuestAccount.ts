// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq, or, sql } from 'drizzle-orm';

import type { DatabaseExecutor } from '@/infra/database/connection';
import { guestAccounts, reservations } from '@/infra/database/schema';
import { canonicalPhone } from '@/shared/text/formatters';

import { digitsOf } from './knownGuestEmail';

// Accounts that are this person's: same e-mail (any case) or same phone (nine-digit indifferent). The CPF is not on a booking, so it cannot be compared here.
export async function findGuestAccountIds(params: { readonly executor: DatabaseExecutor; readonly tenantId: string; readonly email?: string | null | undefined; readonly phone?: string | null | undefined }): Promise<string[]> {
  const email = params.email?.trim().toLowerCase();
  const phone = params.phone ? canonicalPhone(params.phone.replace(/\D/g, '')) : '';
  const matches = [
    ...(email ? [sql`lower(${guestAccounts.email}) = ${email}`] : []),
    ...(phone ? [sql`${digitsOf(guestAccounts.phone)} = ${phone}`] : []),
  ];
  if (matches.length === 0) return [];
  const rows = await params.executor.select({ id: guestAccounts.id }).from(guestAccounts).where(and(eq(guestAccounts.tenantId, params.tenantId), or(...matches)));
  return [...new Set(rows.map((row) => row.id))];
}

// A booking by someone who already has an account goes to that account by itself, when exactly one account is theirs; two candidates link nothing.
export async function linkReservationToExistingAccount(params: { readonly executor: DatabaseExecutor; readonly tenantId: string; readonly reservationId: string }): Promise<{ readonly isLinked: boolean }> {
  const [row] = await params.executor.select({ phone: reservations.guestPhone, email: reservations.guestEmail, accountId: reservations.guestAccountId }).from(reservations)
    .where(and(eq(reservations.id, params.reservationId), eq(reservations.tenantId, params.tenantId)));
  if (!row) return { isLinked: false };
  if (row.accountId) return { isLinked: true };
  const ids = await findGuestAccountIds({ executor: params.executor, tenantId: params.tenantId, email: row.email, phone: row.phone });
  const [only] = ids;
  if (ids.length !== 1 || !only) return { isLinked: false };
  await params.executor.update(reservations).set({ guestAccountId: only }).where(and(eq(reservations.id, params.reservationId), sql`${reservations.guestAccountId} IS NULL`));
  return { isLinked: true };
}

export async function isReservationOnAccount(params: { readonly executor: DatabaseExecutor; readonly reservationId: string }): Promise<boolean> {
  const [row] = await params.executor.select({ accountId: reservations.guestAccountId }).from(reservations).where(eq(reservations.id, params.reservationId));
  return row?.accountId != null;
}
