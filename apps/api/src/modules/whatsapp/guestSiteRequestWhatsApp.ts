// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { reservations } from '@/infra/database/schema';
import { isDemoPhoneNumber } from '@/modules/mail/demoRecipients';
import type { ReservationsService } from '@/modules/reservations/reservations.service';
import { isSiteRequestWhatsAppEnabled } from '@/modules/tenants/companySwitches';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';
import { maskPhone } from '@/shared/logging/redact';

import type { ConversationsService } from './conversations.service';
import type { GuestTemplateSender, StaffOutboundQueue } from './resilience/staffOutboundQueue';
import type { ApprovedTemplatesSource } from './templates/approvedTemplates';
import { fillTemplate, RESERVATION_TEMPLATES, type ReservationTemplateSubject } from './templates/reservationTemplates';

const logger = createLogger('whatsapp.guest-request');

export const GUEST_SITE_REQUEST_TEMPLATE = 'reserva_recebida';
export const GUEST_SITE_QUOTE_TEMPLATE = 'orcamento_recebido';
const LOGGED_ONLY_APP_ENVIRONMENTS: ReadonlySet<string> = new Set(['staging', 'development']);
const idempotencyKeyOf = (reservationId: string): string => `wa:guest-site-request:${reservationId}`;

function templateOf(templateName: string) {
  return RESERVATION_TEMPLATES.find((candidate) => candidate.name === templateName);
}

type RegisterParams = {
  readonly reservationsService: ReservationsService;
  readonly tenantsService: TenantsService;
  readonly outbound: Pick<StaffOutboundQueue, 'enqueueGuestTemplate'>;
  readonly approvedTemplates: ApprovedTemplatesSource;
};

// A reservation or quote request that arrives from the site (never the team, the robot or the panel) gets the approved "pedido recebido" template (reserva_recebida or orcamento_recebido), through the durable queue.
// It never blocks or fails the booking: the job is only persisted here, the worker sends and retries.
export function registerGuestSiteRequestWhatsApp(params: RegisterParams): void {
  const previousOnCreated = params.reservationsService.onCreated;
  params.reservationsService.onCreated = async (tenantId, view) => {
    await previousOnCreated?.(tenantId, view);
    if (view.channel !== 'site' || !['reservation', 'quote'].includes(view.requestType) || isDemoPhoneNumber(view.guestPhone)) return;
    try {
      if (!isSiteRequestWhatsAppEnabled(await params.tenantsService.getSiteSettings(tenantId))) return;
      const template = templateOf(view.requestType === 'quote' ? GUEST_SITE_QUOTE_TEMPLATE : GUEST_SITE_REQUEST_TEMPLATE);
      if (!template?.parametersOf({ guestName: view.guestName, code: view.code, status: view.status, checkIn: view.checkIn, checkOut: view.checkOut, requestType: view.requestType })) return;
      // Unknown (undefined) = Meta could not be asked: try, and let Meta answer.
      const approved = await params.approvedTemplates.approvedNames();
      if (approved !== undefined && !approved.has(template.name)) return;
      await params.outbound.enqueueGuestTemplate({ tenantId, reservationId: view.id, templateName: template.name, idempotencyKey: idempotencyKeyOf(view.id) });
    } catch (error: unknown) {
      logger.warn('guest request message not queued', { reservationId: view.id, error: describeError(error) });
    }
  };
}

// Staging and development keep real guests out of reach: automatic guest messages are only logged there.
export function isGuestMessagingDelivered(appEnvironment: string | undefined): boolean {
  return appEnvironment === undefined || !LOGGED_ONLY_APP_ENVIRONMENTS.has(appEnvironment);
}

// Runs when the worker takes the job: reads the reservation now, so no personal data sits in the queue.
// `isDeliveryEnabled` false (staging, development): the message is only logged, never sent to the guest.
export function createGuestTemplateSender(params: {
  readonly database: Database; readonly conversationsService: Pick<ConversationsService, 'sendSystemTemplate'>; readonly isDeliveryEnabled: boolean;
}): GuestTemplateSender {
  return async ({ tenantId, reservationId, templateName }) => {
    const [row] = await params.database.select().from(reservations).where(and(eq(reservations.tenantId, tenantId), eq(reservations.id, reservationId)));
    const template = templateOf(templateName);
    if (!row || !template) return;
    const subject: ReservationTemplateSubject = { guestName: row.guestName, code: row.code, status: row.status, checkIn: row.checkIn, checkOut: row.checkOut, requestType: row.requestType };
    // The team already answered (confirmed or refused): "estamos conferindo" would be stale.
    const bodyParameters = template.parametersOf(subject);
    if (!bodyParameters) return;
    if (!params.isDeliveryEnabled) {
      logger.info('guest template logged, not sent outside production', { reservationCode: row.code, templateName: template.name, contact: maskPhone(row.guestPhone) });
      return;
    }
    await params.conversationsService.sendSystemTemplate({
      tenantId, phone: row.guestPhone, templateName: template.name, languageCode: template.languageCode, bodyParameters,
      renderedBody: fillTemplate({ body: template.body, parameters: bodyParameters }),
    });
  };
}
