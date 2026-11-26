// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { CustomerModule } from '@adatechnology/customer-module';
import { sessions } from '@adatechnology/meta-whatsapp-module';
import { and, desc, eq, inArray } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { advanceOrders, contacts, guestAccounts, reservations } from '@/infra/database/schema';
import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';
import { NotFoundError } from '@/shared/errors/AppError';
import { canonicalPhone, canonicalPhoneSql } from '@/shared/text/formatters';

import { CUSTOMERS_BASE_PATH } from './customersModule';
import type { CustomersSyncService } from './customersSync.service';

const ACTIVITY_LIMIT = 50;
const CPF_MASK_PREFIX = '•••.•••.•••-';

export type CustomerActivityDependencies = { readonly database: Database; readonly customers: CustomerModule; readonly sync: CustomersSyncService };

// What the panel shows next to the ficha: the reservations, orders and conversations of the same phone, and the site account.
export function buildCustomerActivityRoutes(dependencies: CustomerActivityDependencies): RouteDefinition[] {
  const { database, customers, sync } = dependencies;
  return [
    defineRoute({
      method: 'GET', path: `${CUSTOMERS_BASE_PATH}/customers/:id/activity`, auth: ROUTE_AUTH.STAFF, permission: PERMISSION.CUSTOMERS_READ, tag: 'Clientes',
      summary: 'Reservas, pedidos e conversas do cliente',
      handler: async (context) => {
        const { tenantId } = actorOf(context);
        // The ficha is loaded by tenant first: an id from another company is a 404, never someone else's history.
        const aggregate = await customers.repositories.customers.findById({ companyId: tenantId, id: context.params['id'] ?? '' });
        if (!aggregate) throw new NotFoundError('Cliente');
        const phones = [...new Set(aggregate.phones.map((phone) => canonicalPhone(phone.number)))];
        if (phones.length === 0) return { data: { reservations: [], orders: [], conversations: [], siteAccount: undefined } };
        const [reservationRows, orderRows, conversationRows, accountRows] = await Promise.all([
          database.select({ id: reservations.id, code: reservations.code, kind: reservations.kind, requestType: reservations.requestType, packageName: reservations.packageName,
            checkIn: reservations.checkIn, checkOut: reservations.checkOut, status: reservations.status })
            .from(reservations).where(and(eq(reservations.tenantId, tenantId), inArray(canonicalPhoneSql(reservations.guestPhone), phones)))
            .orderBy(desc(reservations.checkIn)).limit(ACTIVITY_LIMIT),
          database.select({ id: advanceOrders.id, code: advanceOrders.code, scheduledFor: advanceOrders.scheduledFor, status: advanceOrders.status, totalCents: advanceOrders.totalCents })
            .from(advanceOrders).innerJoin(contacts, eq(contacts.id, advanceOrders.contactId))
            .where(and(eq(advanceOrders.tenantId, tenantId), inArray(canonicalPhoneSql(contacts.phone), phones)))
            .orderBy(desc(advanceOrders.scheduledFor)).limit(ACTIVITY_LIMIT),
          database.select({ id: sessions.id, mode: sessions.mode, lastActivity: sessions.lastActivity })
            .from(sessions).where(and(eq(sessions.companyId, tenantId), inArray(canonicalPhoneSql(sessions.whatsappNumber), phones)))
            .orderBy(desc(sessions.lastActivity)).limit(ACTIVITY_LIMIT),
          database.select({ cpfLastDigits: guestAccounts.cpfLastDigits, createdAt: guestAccounts.createdAt }).from(guestAccounts)
            .where(and(eq(guestAccounts.tenantId, tenantId), inArray(canonicalPhoneSql(guestAccounts.phone), phones))).limit(1),
        ]);
        const account = accountRows[0];
        return {
          data: {
            reservations: reservationRows, orders: orderRows, conversations: conversationRows,
            siteAccount: account ? { createdAt: account.createdAt, cpf: account.cpfLastDigits ? `${CPF_MASK_PREFIX}${account.cpfLastDigits.slice(-2)}` : undefined } : undefined,
          },
        };
      },
    }),
    defineRoute({
      method: 'POST', path: `${CUSTOMERS_BASE_PATH}/backfill`, auth: ROUTE_AUTH.STAFF, permission: PERMISSION.CUSTOMERS_WRITE, tag: 'Clientes',
      summary: 'Cria as fichas que faltam a partir de conversas, reservas e contas do site',
      handler: async (context) => ({ data: await sync.backfill(actorOf(context).tenantId) }),
    }),
  ];
}
