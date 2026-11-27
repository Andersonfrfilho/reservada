// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { sql } from 'drizzle-orm';

import type { Application } from '@/app';
import type { AdvanceOrderView } from '@/modules/catalog/advanceOrders.service';
import type { ReservationView } from '@/modules/reservations/reservation.types';
import { buildReservationNotice } from '@/modules/notification/staffNotificationEvents';
import { PANEL_LINK, STAFF_NOTIFICATION_CATEGORY } from '@/modules/notification/staffNotification.constant';

import type { Database } from '../connection';
import { DEMO_NOTIFICATION_DEDUPE_PREFIX, MILLISECONDS_PER_HOUR } from './demoData.constant';

const NOTICE_COUNT = 3;
const MAXIMUM_ORDER_NOTICES = 2;

// A few notices in the team's bell, built like the real ones (same texts, categories and links) over the demo reservations and orders.
export async function seedDemoNotices(params: {
  readonly application: Application;
  readonly database: Database;
  readonly tenantId: string;
  readonly reservations: readonly ReservationView[];
  readonly orders: readonly AdvanceOrderView[];
}): Promise<number> {
  const { application, tenantId } = params;
  const reservationNotices = params.reservations.filter((view) => view.status === 'pending' || view.status === 'confirmed').slice(0, NOTICE_COUNT)
    .flatMap((view) => buildReservationNotice(view) ?? []);
  const cancelled = params.reservations.find((view) => view.status === 'cancelled');
  const orderNotices = params.orders.slice(0, MAXIMUM_ORDER_NOTICES).map((order) => ({
    category: STAFF_NOTIFICATION_CATEGORY.ORDER, title: 'Novo pedido antecipado', message: `${order.customerName} · ${order.people} pessoas`,
    link: PANEL_LINK.ORDER(order.code), dedupeKey: `order:created:${order.id}`,
  }));
  const notices = [
    ...reservationNotices,
    ...(cancelled ? [{ category: STAFF_NOTIFICATION_CATEGORY.CANCELLATION, title: 'Reserva cancelada', message: cancelled.guestName, link: PANEL_LINK.RESERVATION(cancelled.code), dedupeKey: `reservation:cancelled:${cancelled.id}` }] : []),
    ...orderNotices,
  ];
  for (const notice of notices) {
    await application.services.notifyStaff({ ...notice, tenantId, dedupeKey: `${DEMO_NOTIFICATION_DEDUPE_PREFIX}${notice.dedupeKey ?? ''}` });
  }
  await spreadOverTheLastDays({ database: params.database, tenantId, count: notices.length });
  return notices.length;
}

// Notices are written now; spread the demo ones back over the last hours so the bell shows different times.
async function spreadOverTheLastDays(params: { readonly database: Database; readonly tenantId: string; readonly count: number }): Promise<void> {
  if (params.count === 0) return;
  await params.database.execute(sql`UPDATE notification.notifications AS target
    SET created_at = now() - ordered.position * ${6 * MILLISECONDS_PER_HOUR} * interval '1 millisecond', updated_at = now() - ordered.position * ${6 * MILLISECONDS_PER_HOUR} * interval '1 millisecond'
    FROM (SELECT id, row_number() OVER (ORDER BY created_at) AS position FROM notification.notifications
      WHERE company_id = ${params.tenantId} AND dedupe_key LIKE ${`${DEMO_NOTIFICATION_DEDUPE_PREFIX}%`}) AS ordered
    WHERE target.id = ordered.id`);
}
