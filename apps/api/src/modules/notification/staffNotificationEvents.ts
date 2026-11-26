// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { AdvanceOrdersService } from '@/modules/catalog/advanceOrders.service';
import type { ReservationView } from '@/modules/reservations/reservation.types';
import type { ReservationsService } from '@/modules/reservations/reservations.service';

import { HANDOFF_DEDUPE_WINDOW_MS, PANEL_LINK, STAFF_NOTIFICATION_CATEGORY } from './staffNotification.constant';
import type { NotifyStaff } from './staffNotifier';

const CHANNEL_LABEL = { whatsapp: 'pelo WhatsApp', site: 'pelo site', panel: 'pelo painel' } as const;

function formatDay(isoDate: string): string {
  const [, month, day] = isoDate.split('-');
  return `${day}/${month}`;
}

function describeStay(view: ReservationView): string {
  const period = view.checkOut && view.checkOut !== view.checkIn ? `${formatDay(view.checkIn)} a ${formatDay(view.checkOut)}` : formatDay(view.checkIn);
  const place = view.packageName ? `${view.packageName} · ` : '';
  return `${view.guestName} · ${place}${period} · ${view.guests} ${view.guests === 1 ? 'pessoa' : 'pessoas'}`;
}

export function buildReservationNotice(view: ReservationView): Parameters<NotifyStaff>[0] | undefined {
  if (view.channel === 'panel') return undefined;
  const isQuote = view.requestType === 'quote';
  return {
    tenantId: '', category: isQuote ? STAFF_NOTIFICATION_CATEGORY.QUOTE : STAFF_NOTIFICATION_CATEGORY.RESERVATION,
    title: isQuote ? `Novo pedido de orçamento ${CHANNEL_LABEL[view.channel]}` : `Nova pré-reserva ${CHANNEL_LABEL[view.channel]}`,
    message: describeStay(view), link: PANEL_LINK.RESERVATION(view.code), dedupeKey: `reservation:created:${view.id}`,
  };
}

export function buildHandoffDedupeKey(params: { readonly conversationId: string; readonly occurredAt: Date }): string {
  return `handoff:${params.conversationId}:${Math.floor(params.occurredAt.getTime() / HANDOFF_DEDUPE_WINDOW_MS)}`;
}

type RegisterParams = {
  readonly notifyStaff: NotifyStaff;
  readonly reservationsService: ReservationsService;
  readonly advanceOrdersService: AdvanceOrdersService;
};

// New reservations, quotes and advance orders reach the team's inbox as soon as they are saved, whichever channel created them.
export function registerStaffNotifications(params: RegisterParams): void {
  params.reservationsService.onCreated = async (tenantId, view) => {
    const notice = buildReservationNotice(view);
    if (notice) await params.notifyStaff({ ...notice, tenantId });
  };
  params.advanceOrdersService.onCreated = async ({ tenantId, orderId }) => {
    const [order] = (await params.advanceOrdersService.list({ tenantId, orderId })).items;
    if (!order) return;
    await params.notifyStaff({
      tenantId, category: STAFF_NOTIFICATION_CATEGORY.ORDER, title: `Novo pedido antecipado ${CHANNEL_LABEL[order.channel]}`,
      message: `${order.customerName} · ${formatDay(order.scheduledFor)} às ${order.scheduledTime} · ${order.people} ${order.people === 1 ? 'pessoa' : 'pessoas'}`,
      link: PANEL_LINK.ORDER(order.code), dedupeKey: `order:created:${order.id}`,
    });
  };
}
