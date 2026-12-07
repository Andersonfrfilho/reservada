// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { reservations } from '@/infra/database/schema';
import { isDemoPhoneNumber } from '@/modules/mail/demoRecipients';
import { phoneDigitsOf } from '@/modules/postSale/postSale.service';
import type { BotTextRenderer } from '@/modules/notification/botTextRenderer';
import { DEFAULT_SITE_LOCALE, isSiteLocale } from '@/shared/i18n/siteLocales';
import { createLogger } from '@/shared/logging/logger';

import type { ConversationsService } from './conversations.service';
import type { GuestTemplateSender, StaffOutboundQueue } from './resilience/staffOutboundQueue';

const logger = createLogger('whatsapp.account-link');
// Not a Meta template: the job kind of the durable guest queue that carries the "create your password" link of a confirmed reservation.
export const ACCOUNT_LINK_NOTICE = 'aviso_link_conta';
const POST_SALE_SEND_GAP_MS = 30_000;

// One per reservation: a repeated confirmation queues nothing new.
export function enqueueAccountLinkWhatsApp(params: { readonly outbound: Pick<StaffOutboundQueue, 'enqueueGuestTemplate'>; readonly tenantId: string; readonly reservationId: string }): Promise<unknown> {
  return params.outbound.enqueueGuestTemplate({
    tenantId: params.tenantId, reservationId: params.reservationId, templateName: ACCOUNT_LINK_NOTICE, idempotencyKey: `wa:account-link:${params.reservationId}`,
  });
}

export type AccountLinkSenderDependencies = {
  readonly database: Database;
  readonly conversationsService: Pick<ConversationsService, 'sendSystemText' | 'windowStateForPhone'>;
  readonly botTexts: Pick<BotTextRenderer, 'renderBotText'>;
  // The WhatsApp link (its own single-use token, 72 hours); undefined when the account already has a password.
  readonly passwordSetupLink: (params: { readonly tenantId: string; readonly guestId: string }) => Promise<string | undefined>;
  // The post-sale line (Evolution), the owner's approved exception to the 24-hour rule; undefined = no line connected.
  readonly sendFromPostSaleLine: (params: { readonly tenantId: string; readonly to: string; readonly text: string; readonly gapMs: number }) => Promise<{ readonly lineId: string } | undefined>;
  readonly isDeliveryEnabled: boolean;
};

// Owner rule for the official number: an automatic message only inside the 24 hours since the guest's last message. Outside it, only a connected
// post-sale line may send it; with none, nothing goes by WhatsApp (the e-mail carries its own link). Never logs the link nor the phone.
export function createAccountLinkSender(params: AccountLinkSenderDependencies): GuestTemplateSender {
  return async ({ tenantId, reservationId }) => {
    const [row] = await params.database.select().from(reservations).where(and(eq(reservations.tenantId, tenantId), eq(reservations.id, reservationId)));
    if (!row || row.status !== 'confirmed' || !row.guestAccountId || isDemoPhoneNumber(row.guestPhone)) return;
    if (!params.isDeliveryEnabled) {
      logger.info('account link not sent by WhatsApp outside production', { reservationCode: row.code });
      return;
    }
    const { isWindowOpen } = await params.conversationsService.windowStateForPhone({ tenantId, phone: row.guestPhone });
    const link = await params.passwordSetupLink({ tenantId, guestId: row.guestAccountId });
    if (!link) return;
    const locale = isSiteLocale(row.locale) ? row.locale : DEFAULT_SITE_LOCALE;
    const body = await params.botTexts.renderBotText({ tenantId, key: 'reservation_account_link', variables: { reservationCode: row.code, accountLink: link }, locale });
    if (isWindowOpen) {
      await params.conversationsService.sendSystemText({ tenantId, phone: row.guestPhone, body });
      return;
    }
    const sent = await params.sendFromPostSaleLine({ tenantId, to: phoneDigitsOf(row.guestPhone), text: body, gapMs: POST_SALE_SEND_GAP_MS }).catch(() => undefined);
    if (!sent) logger.info('account link not sent by WhatsApp: window closed and no post-sale line (e-mail only)', { reservationCode: row.code });
  };
}
