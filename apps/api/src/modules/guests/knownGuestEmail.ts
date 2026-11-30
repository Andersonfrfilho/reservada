// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, desc, eq, isNotNull, sql, type AnyColumn } from 'drizzle-orm';

import type { DatabaseExecutor } from '@/infra/database/connection';
import { advanceOrders, contacts, guestAccounts, reservations } from '@/infra/database/schema';
import { canonicalPhone } from '@/shared/text/formatters';

const NON_DIGITS = String.raw`'\D', '', 'g'`;
const SQL_NINTH_DIGIT_ARGUMENTS = String.raw`'^55([0-9]{2})([6-9][0-9]{7})$', '55\1' || '9\2'`;

// The same phone with or without the ninth digit, as digits only, whatever the column stores ("+5511…", "5511…").
export const digitsOf = (column: AnyColumn) => sql`regexp_replace(regexp_replace(${column}, ${sql.raw(NON_DIGITS)}), ${sql.raw(SQL_NINTH_DIGIT_ARGUMENTS)})`;

// The address a phone already gave us: the latest reservation or advance order that carries one, else the guest account. Undefined when none.
export async function findKnownGuestEmail(params: { readonly executor: DatabaseExecutor; readonly tenantId: string; readonly whatsappNumber: string }): Promise<string | undefined> {
  const phone = canonicalPhone(params.whatsappNumber.replace(/\D/g, ''));
  const [reservation] = await params.executor.select({ email: reservations.guestEmail }).from(reservations)
    .where(and(eq(reservations.tenantId, params.tenantId), isNotNull(reservations.guestEmail), sql`${digitsOf(reservations.guestPhone)} = ${phone}`))
    .orderBy(desc(reservations.createdAt)).limit(1);
  if (reservation?.email) return reservation.email;
  const [order] = await params.executor.select({ email: advanceOrders.guestEmail }).from(advanceOrders)
    .innerJoin(contacts, eq(contacts.id, advanceOrders.contactId))
    .where(and(eq(advanceOrders.tenantId, params.tenantId), isNotNull(advanceOrders.guestEmail), sql`${digitsOf(contacts.phone)} = ${phone}`))
    .orderBy(desc(advanceOrders.createdAt)).limit(1);
  if (order?.email) return order.email;
  const [account] = await params.executor.select({ email: guestAccounts.email }).from(guestAccounts)
    .where(and(eq(guestAccounts.tenantId, params.tenantId), isNotNull(guestAccounts.email), sql`${digitsOf(guestAccounts.phone)} = ${phone}`))
    .limit(1);
  return account?.email ?? undefined;
}
