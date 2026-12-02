// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { WindowExpiredError } from '@adatechnology/meta-whatsapp-contracts';
import { messages, sessions, type MetaWhatsAppModule, type SessionRow } from '@adatechnology/meta-whatsapp-module';
import { and, desc, eq, gt, sql } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { contacts } from '@/infra/database/schema';
import { runWithBotLocale, setBotLocale } from '@/modules/bot/shared/botLocale';
import { localeOfContact } from '@/modules/contacts/contacts.repository';
import type { BotTextRenderer } from '@/modules/notification/botTextRenderer';
import { PANEL_LINK, STAFF_NOTIFICATION_CATEGORY } from '@/modules/notification/staffNotification.constant';
import type { NotifyStaff } from '@/modules/notification/staffNotifier';
import { AUDIT_ACTION, recordAudit } from '@/modules/staff/shared/audit';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';
import { maskPhone } from '@/shared/logging/redact';

import {
  CONTINGENCY_LEASE_SECONDS, CONTINGENCY_MAXIMUM_ATTEMPTS, CONTINGENCY_NOTICE_MESSAGE, CONTINGENCY_NOTICE_TITLE,
  CONTINGENCY_OUTCOME, CONTINGENCY_STATUS, type ContingencyOutcome, type ContingencyReason,
} from './contingencyReply.constant';

const logger = createLogger('whatsapp.contingency');

export type ContingencyReplyDependencies = {
  readonly database: Database;
  // The module is built after the hooks that call this service.
  readonly getModule: () => MetaWhatsAppModule | undefined;
  readonly botTexts: BotTextRenderer;
  readonly notifyStaff: NotifyStaff;
};

export type ContingencyParams = {
  readonly companyId: string;
  readonly whatsappNumber: string;
  readonly reason: ContingencyReason;
  // The customer message that went unanswered; the latest inbound one when the caller does not know it.
  readonly inboundMessageId?: string | undefined;
};

type ClaimedReply = { readonly session: SessionRow; readonly inboundMessageId: string; readonly inboundAt: Date; readonly rowId: string };

// The customer must never be left without an answer: a short text, the conversation to the team, and a notice. Once per customer message.
export class ContingencyReplyService {
  constructor(private readonly dependencies: ContingencyReplyDependencies) {}

  async replyOnce(params: ContingencyParams): Promise<ContingencyOutcome> {
    const claimed = await this.claim(params);
    if (claimed === 'nothing') return CONTINGENCY_OUTCOME.NOTHING_TO_ANSWER;
    if (!claimed) return CONTINGENCY_OUTCOME.ALREADY_HANDLED;
    try {
      return await this.handle({ ...params, claimed });
    } catch (error: unknown) {
      logger.error('contingency reply failed', { contact: maskPhone(params.whatsappNumber), reason: params.reason, error: describeError(error) });
      return CONTINGENCY_OUTCOME.SEND_FAILED;
    }
  }

  private async handle(params: ContingencyParams & { readonly claimed: ClaimedReply }): Promise<ContingencyOutcome> {
    const { claimed } = params;
    if (await this.hasAgentAnswered(claimed)) return this.finish({ rowId: claimed.rowId, status: CONTINGENCY_STATUS.SKIPPED }, CONTINGENCY_OUTCOME.HUMAN_ANSWERED);
    await this.handOffAndNotify(params);
    const outcome = await this.sendText(params);
    if (outcome === CONTINGENCY_OUTCOME.SENT) return this.finish({ rowId: claimed.rowId, status: CONTINGENCY_STATUS.SENT }, outcome);
    if (outcome === CONTINGENCY_OUTCOME.UNSENDABLE) return this.finish({ rowId: claimed.rowId, status: CONTINGENCY_STATUS.UNSENDABLE }, outcome);
    return outcome;
  }

  // One row per inbound message (unique); the update is the lease that keeps two instances from sending the same text.
  private async claim(params: ContingencyParams): Promise<ClaimedReply | 'nothing' | undefined> {
    const { database } = this.dependencies;
    const [session] = await database.select().from(sessions).where(and(eq(sessions.companyId, params.companyId), eq(sessions.whatsappNumber, params.whatsappNumber)));
    if (!session) return 'nothing';
    const inbound = await this.findInbound({ sessionId: session.id, inboundMessageId: params.inboundMessageId });
    if (!inbound) return 'nothing';
    await database.execute(sql`
      INSERT INTO whatsapp_contingency_replies (tenant_id, session_id, inbound_message_id, reason)
      VALUES (${params.companyId}, ${session.id}, ${inbound.id}, ${params.reason}) ON CONFLICT (inbound_message_id) DO NOTHING`);
    const rows = await database.execute(sql`
      UPDATE whatsapp_contingency_replies
      SET attempts = attempts + 1, taken_until = now() + make_interval(secs => ${CONTINGENCY_LEASE_SECONDS})
      WHERE inbound_message_id = ${inbound.id} AND status = ${CONTINGENCY_STATUS.PENDING} AND attempts < ${CONTINGENCY_MAXIMUM_ATTEMPTS}
        AND (taken_until IS NULL OR taken_until < now())
      RETURNING id`);
    const row = rows[0] as { id: string } | undefined;
    return row ? { session, inboundMessageId: inbound.id, inboundAt: inbound.createdAt, rowId: row.id } : undefined;
  }

  private async findInbound(params: { readonly sessionId: string; readonly inboundMessageId: string | undefined }): Promise<{ id: string; createdAt: Date } | undefined> {
    const conditions = [eq(messages.sessionId, params.sessionId), eq(messages.direction, 'inbound')];
    if (params.inboundMessageId) conditions.push(eq(messages.id, params.inboundMessageId));
    const [row] = await this.dependencies.database.select({ id: messages.id, createdAt: messages.createdAt }).from(messages)
      .where(and(...conditions)).orderBy(desc(messages.createdAt)).limit(1);
    return row;
  }

  private async hasAgentAnswered(claimed: ClaimedReply): Promise<boolean> {
    const [row] = await this.dependencies.database.select({ id: messages.id }).from(messages).where(and(
      eq(messages.sessionId, claimed.session.id), eq(messages.direction, 'outbound'), eq(messages.sender, 'agent'), gt(messages.createdAt, claimed.inboundAt),
    )).limit(1);
    return row !== undefined;
  }

  private async finish(params: { readonly rowId: string; readonly status: string }, outcome: ContingencyOutcome): Promise<ContingencyOutcome> {
    await this.dependencies.database.execute(sql`UPDATE whatsapp_contingency_replies SET status = ${params.status}, handled_at = now(), taken_until = NULL WHERE id = ${params.rowId}`);
    return outcome;
  }

  // Each step is best effort on its own: a failed notice must not stop the text, and the other way round.
  private async handOffAndNotify(params: ContingencyParams & { readonly claimed: ClaimedReply }): Promise<void> {
    const { companyId, whatsappNumber, claimed } = params;
    const isAlreadyWithTeam = claimed.session.mode === 'human' || claimed.session.humanRequestedAt !== null;
    if (!isAlreadyWithTeam) await this.dependencies.getModule()?.conversations.requestHuman.execute({ companyId, whatsappNumber })
      .catch((error: unknown) => logger.error('contingency handoff failed', { contact: maskPhone(whatsappNumber), error: describeError(error) }));
    await this.dependencies.notifyStaff({
      tenantId: companyId, category: STAFF_NOTIFICATION_CATEGORY.CONTINGENCY, title: CONTINGENCY_NOTICE_TITLE, message: CONTINGENCY_NOTICE_MESSAGE,
      link: PANEL_LINK.CONVERSATION(claimed.session.id), dedupeKey: `contingency:${claimed.inboundMessageId}`,
    });
    await recordAudit({
      executor: this.dependencies.database, tenantId: companyId, actorId: undefined, actorKind: 'system', action: AUDIT_ACTION.CONVERSATION_CONTINGENCY,
      targetKind: 'conversation', targetId: claimed.session.id, metadata: { reason: params.reason },
    }).catch((error: unknown) => logger.error('contingency audit failed', { error: describeError(error) }));
  }

  private async sendText(params: ContingencyParams): Promise<ContingencyOutcome> {
    const { companyId, whatsappNumber } = params;
    const module = this.dependencies.getModule();
    if (!module) return CONTINGENCY_OUTCOME.SEND_FAILED;
    try {
      const body = await this.renderText({ companyId, whatsappNumber });
      await module.conversations.send.sendText({ companyId, whatsappNumber, body, sender: 'bot', startState: 'start' });
      return CONTINGENCY_OUTCOME.SENT;
    } catch (error: unknown) {
      if (error instanceof WindowExpiredError) return CONTINGENCY_OUTCOME.UNSENDABLE;
      logger.error('contingency text not sent', { contact: maskPhone(whatsappNumber), error: describeError(error) });
      return CONTINGENCY_OUTCOME.SEND_FAILED;
    }
  }

  private renderText(params: { readonly companyId: string; readonly whatsappNumber: string }): Promise<string> {
    return runWithBotLocale(async () => {
      const [contact] = await this.dependencies.database.select({ locale: contacts.locale }).from(contacts)
        .where(and(eq(contacts.tenantId, params.companyId), eq(contacts.phone, params.whatsappNumber)));
      setBotLocale(contact ? localeOfContact(contact) : undefined);
      return this.dependencies.botTexts.renderBotText({ tenantId: params.companyId, key: 'contingency_reply' });
    });
  }
}
