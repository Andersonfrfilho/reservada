// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { guestAccounts, reservations } from '@/infra/database/schema';
import { isDemoPhoneNumber } from '@/modules/mail/demoRecipients';
import type { BotTextRenderer } from '@/modules/notification/botTextRenderer';
import { DEFAULT_SITE_LOCALE, isSiteLocale } from '@/shared/i18n/siteLocales';
import { createLogger } from '@/shared/logging/logger';
import { maskPhone } from '@/shared/logging/redact';
import { canonicalPhone } from '@/shared/text/formatters';

import type { ConversationsService } from './conversations.service';
import type { GuestTemplateSender, StaffOutboundQueue } from './resilience/staffOutboundQueue';

const logger = createLogger('whatsapp.boleto-issued');
// Not a Meta template: the job kind of the durable guest queue that carries the boleto (PDF link and typeable line) once it exists.
export const BOLETO_ISSUED_NOTICE = 'aviso_boleto_gerado';

export type OpenBoleto = { readonly url: string | null; readonly identificationField: string | null; readonly dueAt: string | null };

// One per boleto of a reservation (the round counts the times the guest changed the way to pay): a repeat queues nothing new.
export function enqueueBoletoIssuedWhatsApp(params: {
  readonly outbound: Pick<StaffOutboundQueue, 'enqueueGuestTemplate'>; readonly tenantId: string; readonly reservationId: string; readonly round: number;
}): Promise<unknown> {
  return params.outbound.enqueueGuestTemplate({
    tenantId: params.tenantId, reservationId: params.reservationId, templateName: BOLETO_ISSUED_NOTICE, idempotencyKey: `wa:boleto-issued:${params.reservationId}:${params.round}`,
  });
}

async function isPhoneProvenByAccount(params: { readonly database: Database; readonly tenantId: string; readonly guestAccountId: string | null; readonly phone: string }): Promise<boolean> {
  if (!params.guestAccountId) return false;
  const [account] = await params.database.select({ phone: guestAccounts.phone, phoneVerifiedAt: guestAccounts.phoneVerifiedAt }).from(guestAccounts)
    .where(and(eq(guestAccounts.tenantId, params.tenantId), eq(guestAccounts.id, params.guestAccountId)));
  return Boolean(account?.phoneVerifiedAt) && canonicalPhone((account?.phone ?? '').replace(/\D/g, '')) === canonicalPhone(params.phone.replace(/\D/g, ''));
}

function dueDateText(isoInstant: string | null, timeZone: string): string {
  if (!isoInstant) return '';
  return new Intl.DateTimeFormat('pt-BR', { timeZone, day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(isoInstant));
}

// Owner rule for the official number: an automatic message only inside the 24 hours since the guest's last message, as free text (no cost). Outside the window nothing
// goes out by WhatsApp (the post-sale exception does not cover payments): the boleto stays in the guest area. Only the reservation's own phone ever receives it, and only
// while the boleto is still open (a paid, cancelled or lapsed one sends nothing). The typeable line goes alone in a second message, to copy.
export function createBoletoIssuedSender(params: {
  readonly database: Database;
  readonly conversationsService: Pick<ConversationsService, 'sendSystemText' | 'windowStateForPhone'>;
  readonly botTexts: Pick<BotTextRenderer, 'renderBotText'>;
  readonly openBoletoOf: (params: { readonly tenantId: string; readonly reservationId: string }) => Promise<OpenBoleto | null>;
  readonly timeZoneOf: (tenantId: string) => Promise<string>;
  readonly isDeliveryEnabled: boolean;
}): GuestTemplateSender {
  return async ({ tenantId, reservationId }) => {
    const [row] = await params.database.select().from(reservations).where(and(eq(reservations.tenantId, tenantId), eq(reservations.id, reservationId)));
    if (!row || row.status !== 'awaiting_payment' || isDemoPhoneNumber(row.guestPhone)) return;
    // A phone typed in a form or in the site chat proves nothing: the boleto (it carries the payer's name and CPF) goes only to a number the owner's own account proved.
    if (!(await isPhoneProvenByAccount({ database: params.database, tenantId, guestAccountId: row.guestAccountId, phone: row.guestPhone }))) {
      logger.info('boleto notice not sent by WhatsApp: the reservation phone is not proven by the guest account', { reservationCode: row.code });
      return;
    }
    if (!params.isDeliveryEnabled) {
      logger.info('boleto notice logged, not sent outside production', { reservationCode: row.code, contact: maskPhone(row.guestPhone) });
      return;
    }
    const { isWindowOpen } = await params.conversationsService.windowStateForPhone({ tenantId, phone: row.guestPhone });
    if (!isWindowOpen) {
      logger.info('boleto notice not sent by WhatsApp: window closed (guest area only)', { reservationCode: row.code });
      return;
    }
    const boleto = await params.openBoletoOf({ tenantId, reservationId });
    if (!boleto || (!boleto.url && !boleto.identificationField)) return;
    const locale = isSiteLocale(row.locale) ? row.locale : DEFAULT_SITE_LOCALE;
    const dueDate = dueDateText(boleto.dueAt, await params.timeZoneOf(tenantId));
    const key = boleto.url ? 'payment_boleto_issued' : 'payment_boleto_issued_line';
    const body = await params.botTexts.renderBotText({ tenantId, key, variables: { reservationCode: row.code, boletoUrl: boleto.url ?? '', boletoDueDate: dueDate }, locale });
    await params.conversationsService.sendSystemText({ tenantId, phone: row.guestPhone, body });
    if (boleto.identificationField) await params.conversationsService.sendSystemText({ tenantId, phone: row.guestPhone, body: boleto.identificationField });
  };
}
