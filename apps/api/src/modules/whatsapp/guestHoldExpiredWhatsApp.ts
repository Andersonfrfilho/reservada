// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { reservations } from '@/infra/database/schema';
import { HOLD_STATUS } from '@/modules/reservations/holdGuards';
import { isDemoPhoneNumber } from '@/modules/mail/demoRecipients';
import type { BotTextRenderer } from '@/modules/notification/botTextRenderer';
import { DEFAULT_SITE_LOCALE, isSiteLocale, type SiteLocale } from '@/shared/i18n/siteLocales';
import { createLogger } from '@/shared/logging/logger';
import { maskPhone } from '@/shared/logging/redact';

import type { ConversationsService } from './conversations.service';
import type { GuestTemplateSender, StaffOutboundQueue } from './resilience/staffOutboundQueue';
import type { ApprovedTemplatesSource } from './templates/approvedTemplates';
import { fillTemplate, HOLD_EXPIRED_TEMPLATE, HOLD_EXPIRED_VARIANTS, RESERVATION_TEMPLATES } from './templates/reservationTemplates';

const logger = createLogger('whatsapp.hold-expired');

// The key carries the timer's nonce: a retry or a second run of the same timer never queues a second message.
export function enqueueHoldExpiredWhatsApp(params: {
  readonly outbound: Pick<StaffOutboundQueue, 'enqueueGuestTemplate'>; readonly tenantId: string; readonly reservationId: string; readonly holdNonce: string;
}): Promise<unknown> {
  return params.outbound.enqueueGuestTemplate({
    tenantId: params.tenantId, reservationId: params.reservationId, templateName: HOLD_EXPIRED_TEMPLATE, idempotencyKey: `wa:hold-expired:${params.reservationId}:${params.holdNonce}`,
  });
}

type SenderParams = {
  readonly database: Database;
  readonly conversationsService: Pick<ConversationsService, 'sendSystemText' | 'sendSystemTemplate' | 'windowStateForPhone'>;
  readonly botTexts: Pick<BotTextRenderer, 'renderBotText'>;
  readonly approvedTemplates: ApprovedTemplatesSource;
  readonly bookingUrl: () => string;
  // False in staging and development: the message is only logged.
  readonly isDeliveryEnabled: boolean;
};

// The contact's language when Meta approved it; otherwise Portuguese when that one is approved; otherwise none (e-mail only). Unknown approval = try the contact's language.
function pickApprovedVariant(params: { readonly locale: SiteLocale; readonly approvedLanguages: ReadonlySet<string> | undefined }): (typeof HOLD_EXPIRED_VARIANTS)[SiteLocale] | undefined {
  const own = HOLD_EXPIRED_VARIANTS[params.locale];
  if (params.approvedLanguages === undefined || params.approvedLanguages.has(own.languageCode)) return own;
  const fallback = HOLD_EXPIRED_VARIANTS[DEFAULT_SITE_LOCALE];
  return params.approvedLanguages.has(fallback.languageCode) ? fallback : undefined;
}

// The text and the template go out in the language the guest used (same source as the e-mail: the reservation's locale; Portuguese when unknown).
// Runs when the outbound worker takes the job (the reservation is read now: no personal data in the queue). Inside the 24 h window the company's own text
// (Robô → Textos) goes out; outside it the approved template does, and without an approved template the guest is reached by e-mail only.
export function createHoldExpiredSender(params: SenderParams): GuestTemplateSender {
  return async ({ tenantId, reservationId }) => {
    const [row] = await params.database.select().from(reservations).where(and(eq(reservations.tenantId, tenantId), eq(reservations.id, reservationId)));
    if (!row || row.status !== HOLD_STATUS.EXPIRED || isDemoPhoneNumber(row.guestPhone)) return;
    if (!params.isDeliveryEnabled) {
      logger.info('hold expiry notice logged, not sent outside production', { reservationCode: row.code, contact: maskPhone(row.guestPhone) });
      return;
    }
    const locale = isSiteLocale(row.locale) ? row.locale : DEFAULT_SITE_LOCALE;
    const { isWindowOpen } = await params.conversationsService.windowStateForPhone({ tenantId, phone: row.guestPhone });
    if (isWindowOpen) {
      const body = await params.botTexts.renderBotText({ tenantId, key: 'reservation_hold_expired', variables: { reservationCode: row.code, bookingUrl: params.bookingUrl() }, locale });
      await params.conversationsService.sendSystemText({ tenantId, phone: row.guestPhone, body });
      return;
    }
    const template = RESERVATION_TEMPLATES.find((candidate) => candidate.name === HOLD_EXPIRED_TEMPLATE);
    const bodyParameters = template?.parametersOf({ guestName: row.guestName, code: row.code, status: row.status, checkIn: row.checkIn, checkOut: row.checkOut });
    if (!template || !bodyParameters) return;
    const approvedLanguages = await params.approvedTemplates.approvedLanguages(template.name);
    const variant = pickApprovedVariant({ locale, approvedLanguages });
    if (!variant) {
      logger.info('hold expiry notice not sent: template not approved and window closed', { reservationCode: row.code });
      return;
    }
    await params.conversationsService.sendSystemTemplate({
      tenantId, phone: row.guestPhone, templateName: template.name, languageCode: variant.languageCode, bodyParameters, renderedBody: fillTemplate({ body: variant.body, parameters: bodyParameters }),
    });
  };
}
