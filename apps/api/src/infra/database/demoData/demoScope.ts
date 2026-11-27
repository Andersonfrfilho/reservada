// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { customerPhones, customers } from '@adatechnology/customer-module/schema';
import { sessions } from '@adatechnology/meta-whatsapp-module';
import { and, eq, inArray, or, sql, type AnyColumn, type SQL } from 'drizzle-orm';

import type { Database } from '../connection';
import { advanceOrders, contacts, reservations } from '../schema';
import { DEMO_PHONE_DIGITS_PATTERN } from './demoData.constant';

export type DemoScope = {
  readonly contactIds: string[];
  readonly sessions: { readonly id: string; readonly whatsappNumber: string }[];
  readonly reservations: { readonly id: string; readonly code: string }[];
  readonly orders: { readonly id: string; readonly code: string }[];
  readonly customerIds: string[];
};

export const isDemoPhone = (column: AnyColumn): SQL => sql`regexp_replace(${column}, '\\D', '', 'g') ~ ${DEMO_PHONE_DIGITS_PATTERN}`;

export const isScopeEmpty = (scope: DemoScope): boolean => (
  scope.contactIds.length + scope.sessions.length + scope.reservations.length + scope.orders.length + scope.customerIds.length === 0
);

// What belongs to the demo is decided by the fictional phone numbers alone: no ledger, no extra column.
export async function findDemoScope(params: { readonly database: Database; readonly tenantId: string }): Promise<DemoScope> {
  const { database, tenantId } = params;
  const contactRows = await database.select({ id: contacts.id }).from(contacts).where(and(eq(contacts.tenantId, tenantId), isDemoPhone(contacts.phone)));
  const contactIds = contactRows.map((row) => row.id);
  const [sessionRows, reservationRows, customerRows] = await Promise.all([
    database.select({ id: sessions.id, whatsappNumber: sessions.whatsappNumber }).from(sessions)
      .where(and(eq(sessions.companyId, tenantId), isDemoPhone(sessions.whatsappNumber))),
    database.select({ id: reservations.id, code: reservations.code }).from(reservations)
      .where(and(eq(reservations.tenantId, tenantId), or(isDemoPhone(reservations.guestPhone), contactIds.length > 0 ? inArray(reservations.contactId, contactIds) : undefined))),
    database.selectDistinct({ id: customers.id }).from(customers).innerJoin(customerPhones, eq(customerPhones.customerId, customers.id))
      .where(and(eq(customers.companyId, tenantId), isDemoPhone(customerPhones.number))),
  ]);
  const orderRows = contactIds.length === 0 ? [] : await database.select({ id: advanceOrders.id, code: advanceOrders.code }).from(advanceOrders)
    .where(and(eq(advanceOrders.tenantId, tenantId), inArray(advanceOrders.contactId, contactIds)));
  return { contactIds, sessions: sessionRows, reservations: reservationRows, orders: orderRows, customerIds: customerRows.map((row) => row.id) };
}
