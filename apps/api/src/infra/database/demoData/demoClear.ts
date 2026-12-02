// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { customers } from '@adatechnology/customer-module/schema';
import { and, eq, inArray, or, sql } from 'drizzle-orm';

import type { Application } from '@/app';
import { PANEL_LINK } from '@/modules/notification/staffNotification.constant';
import { conversationKeyOf } from '@/modules/whatsapp/postgresInboundQueue';

import type { Database } from '../connection';
import { advanceOrderItems, advanceOrders, auditEvents, contacts, guestAccounts, guestSessions, reservations } from '../schema';
import { removeDemoCommunity } from './demoCommunityClear';
import { clearDemoLeads } from './demoLeads';
import { DEMO_NOTIFICATION_DEDUPE_PREFIX } from './demoData.constant';
import { findDemoScope, type DemoScope } from './demoScope';

export type DemoClearResult = {
  readonly conversations: number;
  readonly reservations: number;
  readonly orders: number;
  readonly customers: number;
  readonly contacts: number;
  readonly notifications: number;
  readonly guestAccounts: number;
  readonly communityPosts: number;
  readonly communityReports: number;
  readonly communityImages: number;
  readonly leads: number;
};

type ClearParams = { readonly database: Database; readonly application: Application; readonly tenantId: string };

async function removeNotifications(params: { readonly database: Database; readonly tenantId: string; readonly scope: DemoScope }): Promise<number> {
  const links = [
    ...params.scope.reservations.map((reservation) => PANEL_LINK.RESERVATION(reservation.code)),
    ...params.scope.orders.map((order) => PANEL_LINK.ORDER(order.code)),
    ...params.scope.sessions.map((session) => PANEL_LINK.CONVERSATION(session.id)),
  ];
  const linkMatch = links.length > 0 ? sql`payload->>'link' IN (${sql.join(links.map((link) => sql`${link}`), sql`, `)})` : sql`false`;
  const removed = await params.database.execute(sql`DELETE FROM notification.notifications WHERE company_id = ${params.tenantId}
    AND (${linkMatch} OR dedupe_key LIKE ${`${DEMO_NOTIFICATION_DEDUPE_PREFIX}%`}) RETURNING id`);
  return removed.length;
}

async function removeConversations(params: ClearParams & { readonly scope: DemoScope }): Promise<void> {
  for (const session of params.scope.sessions) {
    const key = conversationKeyOf({ companyId: params.tenantId, whatsappNumber: session.whatsappNumber });
    await params.database.execute(sql`DELETE FROM whatsapp_inbound_jobs WHERE conversation_key = ${key}`);
    await params.application.whatsapp.module.conversations.delete.execute({ companyId: params.tenantId, whatsappNumber: session.whatsappNumber });
  }
}

async function removeOrdersAndReservations(params: { readonly database: Database; readonly tenantId: string; readonly scope: DemoScope }): Promise<number> {
  const { database, tenantId, scope } = params;
  const reservationIds = scope.reservations.map((reservation) => reservation.id);
  const orderRows = await database.select({ id: advanceOrders.id }).from(advanceOrders).where(and(
    eq(advanceOrders.tenantId, tenantId),
    or(scope.contactIds.length > 0 ? inArray(advanceOrders.contactId, scope.contactIds) : undefined, reservationIds.length > 0 ? inArray(advanceOrders.reservationId, reservationIds) : undefined),
  ));
  const orderIds = orderRows.map((row) => row.id);
  const auditTargets = [...reservationIds, ...orderIds, ...scope.sessions.map((session) => session.id)];
  if (auditTargets.length > 0) await database.delete(auditEvents).where(and(eq(auditEvents.tenantId, tenantId), inArray(auditEvents.targetId, auditTargets)));
  if (orderIds.length > 0) {
    await database.delete(advanceOrderItems).where(inArray(advanceOrderItems.orderId, orderIds));
    await database.delete(advanceOrders).where(inArray(advanceOrders.id, orderIds));
  }
  if (reservationIds.length > 0) await database.delete(reservations).where(inArray(reservations.id, reservationIds));
  return orderIds.length;
}

// Removes exactly what `seedDemoData` made (found by the demo phone numbers); real rows are never matched.
export async function clearDemoData(params: ClearParams): Promise<DemoClearResult> {
  const { database, tenantId } = params;
  const scope = await findDemoScope({ database, tenantId });
  const notifications = await removeNotifications({ database, tenantId, scope });
  const community = await removeDemoCommunity({ database, tenantId, accountIds: scope.guestAccountIds });
  const orders = await removeOrdersAndReservations({ database, tenantId, scope });
  await removeConversations({ ...params, scope });
  if (scope.guestAccountIds.length > 0) {
    await database.delete(guestSessions).where(inArray(guestSessions.guestId, scope.guestAccountIds));
    await database.delete(guestAccounts).where(inArray(guestAccounts.id, scope.guestAccountIds));
  }
  if (scope.customerIds.length > 0) await database.delete(customers).where(inArray(customers.id, scope.customerIds));
  if (scope.contactIds.length > 0) await database.delete(contacts).where(inArray(contacts.id, scope.contactIds));
  const leads = await clearDemoLeads({ database, tenantId });
  return {
    leads, conversations: scope.sessions.length, reservations: scope.reservations.length, orders,
    customers: scope.customerIds.length, contacts: scope.contactIds.length, notifications,
    guestAccounts: scope.guestAccountIds.length,
    communityPosts: community.posts, communityReports: community.reports, communityImages: community.images,
  };
}
