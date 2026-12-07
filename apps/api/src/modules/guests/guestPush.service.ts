// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { NotificationModule } from '@adatechnology/notification-module';
import { and, eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { advanceOrders, reservations } from '@/infra/database/schema';
import { GUEST_NOTICE_TEMPLATE_KEY, STAFF_NOTICE_PUSH_CHANNEL } from '@/modules/notification/staffNotification.constant';
import { describeError } from '@/shared/errors/describeError';
import { DEFAULT_SITE_LOCALE, isSiteLocale, type SiteLocale } from '@/shared/i18n/siteLocales';
import { createLogger } from '@/shared/logging/logger';

const logger = createLogger('guest-push');
const GUEST_AREA_LINK = '/conta';
const CATEGORY = 'guest';

type NoticeWords = { readonly reservation: string; readonly order: string; readonly status: Readonly<Record<string, string>> };
const WORDS: Readonly<Record<SiteLocale, NoticeWords>> = {
  'pt-BR': { reservation: 'Reserva', order: 'Pedido', status: { confirmed: 'Confirmada', payment_confirming: 'Pagamento em confirmação', cancelled: 'Cancelada', refused: 'Recusada', expired: 'Prazo encerrado', order_confirmed: 'Confirmado', order_delivered: 'Entregue', order_cancelled: 'Cancelado' } },
  en: { reservation: 'Reservation', order: 'Order', status: { confirmed: 'Confirmed', payment_confirming: 'Payment being confirmed', cancelled: 'Cancelled', refused: 'Declined', expired: 'Deadline passed', order_confirmed: 'Confirmed', order_delivered: 'Delivered', order_cancelled: 'Cancelled' } },
  es: { reservation: 'Reserva', order: 'Pedido', status: { confirmed: 'Confirmada', payment_confirming: 'Pago en confirmación', cancelled: 'Cancelada', refused: 'Rechazada', expired: 'Plazo vencido', order_confirmed: 'Confirmado', order_delivered: 'Entregado', order_cancelled: 'Cancelado' } },
  'zh-CN': { reservation: '预订', order: '点单', status: { confirmed: '已确认', payment_confirming: '付款确认中', cancelled: '已取消', refused: '已拒绝', expired: '已逾期', order_confirmed: '已确认', order_delivered: '已送达', order_cancelled: '已取消' } },
};

// The guest is a recipient of the notification module next to the team, by the account's own UUID (the module keys recipients by UUID; ids never repeat across tables).
const recipientOf = (guestId: string): string => guestId;
const localeOf = (value: string | null): SiteLocale => (value && isSiteLocale(value) ? value : DEFAULT_SITE_LOCALE);

// The guest's own phone or browser (guest area "Avisar no navegador"): the device is registered in the notification module, and a change of the
// reservation or of an order reaches it as a push, even with the site closed. Best effort: a push that fails is logged, never fails the change.
export class GuestPushService {
  constructor(private readonly dependencies: { readonly database: Database; readonly notification: NotificationModule; readonly isPushEnabled: boolean }) {}

  get isEnabled(): boolean {
    return this.dependencies.isPushEnabled;
  }

  async register(params: { readonly tenantId: string; readonly guestId: string; readonly subscription: string; readonly locale: string | undefined }): Promise<{ readonly id: string }> {
    const device = await this.dependencies.notification.useCases.registerDevice.execute({
      companyId: params.tenantId, userId: recipientOf(params.guestId), platform: 'web', driver: 'webpush', token: params.subscription, ...(params.locale ? { locale: params.locale } : {}),
    });
    return { id: device.id };
  }

  async unregister(params: { readonly tenantId: string; readonly guestId: string; readonly deviceId: string }): Promise<void> {
    await this.dependencies.notification.useCases.unregisterDevice.execute({ companyId: params.tenantId, userId: recipientOf(params.guestId), id: params.deviceId });
  }

  async reservationChanged(params: { readonly tenantId: string; readonly reservationId: string }): Promise<void> {
    const [row] = await this.dependencies.database.select().from(reservations).where(and(eq(reservations.tenantId, params.tenantId), eq(reservations.id, params.reservationId)));
    if (!row?.guestAccountId) return;
    const words = WORDS[localeOf(row.locale)];
    const status = words.status[row.status];
    if (!status) return;
    await this.send({ tenantId: row.tenantId, guestId: row.guestAccountId, title: `${words.reservation} ${row.code}`, message: status, dedupeKey: `guest-push:reservation:${row.id}:${row.status}` });
  }

  async orderChanged(params: { readonly tenantId: string; readonly orderId: string }): Promise<void> {
    const [row] = await this.dependencies.database.select({ order: advanceOrders, guestId: reservations.guestAccountId, locale: reservations.locale }).from(advanceOrders)
      .innerJoin(reservations, eq(reservations.id, advanceOrders.reservationId)).where(and(eq(advanceOrders.tenantId, params.tenantId), eq(advanceOrders.id, params.orderId)));
    if (!row?.guestId) return;
    const words = WORDS[localeOf(row.locale)];
    const status = words.status[`order_${row.order.status}`];
    if (!status) return;
    await this.send({ tenantId: params.tenantId, guestId: row.guestId, title: `${words.order} ${row.order.code}`, message: status, dedupeKey: `guest-push:order:${row.order.id}:${row.order.status}` });
  }

  private async send(params: { readonly tenantId: string; readonly guestId: string; readonly title: string; readonly message: string; readonly dedupeKey: string }): Promise<void> {
    if (!this.dependencies.isPushEnabled) return;
    try {
      await this.dependencies.notification.useCases.sendNotification.execute({
        companyId: params.tenantId, recipientUserId: recipientOf(params.guestId), category: CATEGORY, templateKey: GUEST_NOTICE_TEMPLATE_KEY,
        payload: { title: params.title, message: params.message, link: GUEST_AREA_LINK }, channels: [STAFF_NOTICE_PUSH_CHANNEL], dedupeKey: params.dedupeKey,
      });
    } catch (error: unknown) {
      logger.warn('guest push not delivered', { error: describeError(error) });
    }
  }
}
