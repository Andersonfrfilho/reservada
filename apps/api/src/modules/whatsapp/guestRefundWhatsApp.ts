// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { reservations } from '@/infra/database/schema';
import { isDemoPhoneNumber } from '@/modules/mail/demoRecipients';
import type { BotTextRenderer } from '@/modules/notification/botTextRenderer';
import { DEFAULT_SITE_LOCALE, isSiteLocale } from '@/shared/i18n/siteLocales';
import { createLogger } from '@/shared/logging/logger';
import { maskPhone } from '@/shared/logging/redact';

import type { ConversationsService } from './conversations.service';
import type { GuestTemplateSender, StaffOutboundQueue } from './resilience/staffOutboundQueue';

const logger = createLogger('whatsapp.payment-refunded');
// Not a Meta template: the job kind that carries it is the durable guest queue; the text only goes inside the 24-hour window.
export const PAYMENT_REFUNDED_NOTICE = 'aviso_estorno_pagamento';

// One per refund notice from the provider (its event id): a repeated notice queues nothing new.
export function enqueuePaymentRefundedWhatsApp(params: {
  readonly outbound: Pick<StaffOutboundQueue, 'enqueueGuestTemplate'>; readonly tenantId: string; readonly reservationId: string; readonly eventId: string;
}): Promise<unknown> {
  return params.outbound.enqueueGuestTemplate({
    tenantId: params.tenantId, reservationId: params.reservationId, templateName: PAYMENT_REFUNDED_NOTICE, idempotencyKey: `wa:payment-refunded:${params.reservationId}:${params.eventId}`,
  });
}

// Owner rule for the official number: an automatic message only inside the 24 hours since the guest's last message, as a free text (no cost).
// Outside the window nothing goes out by WhatsApp (there is no approved template for it): the guest already has the e-mail.
export function createPaymentRefundedSender(params: {
  readonly database: Database;
  readonly conversationsService: Pick<ConversationsService, 'sendSystemText' | 'windowStateForPhone'>;
  readonly botTexts: Pick<BotTextRenderer, 'renderBotText'>;
  readonly isDeliveryEnabled: boolean;
}): GuestTemplateSender {
  return async ({ tenantId, reservationId }) => {
    const [row] = await params.database.select().from(reservations).where(and(eq(reservations.tenantId, tenantId), eq(reservations.id, reservationId)));
    if (!row || isDemoPhoneNumber(row.guestPhone)) return;
    if (!params.isDeliveryEnabled) {
      logger.info('refund notice logged, not sent outside production', { reservationCode: row.code, contact: maskPhone(row.guestPhone) });
      return;
    }
    const { isWindowOpen } = await params.conversationsService.windowStateForPhone({ tenantId, phone: row.guestPhone });
    if (!isWindowOpen) {
      logger.info('refund notice not sent by WhatsApp: window closed (e-mail only)', { reservationCode: row.code });
      return;
    }
    const locale = isSiteLocale(row.locale) ? row.locale : DEFAULT_SITE_LOCALE;
    const body = await params.botTexts.renderBotText({ tenantId, key: 'payment_refunded', variables: { reservationCode: row.code }, locale });
    await params.conversationsService.sendSystemText({ tenantId, phone: row.guestPhone, body });
  };
}
