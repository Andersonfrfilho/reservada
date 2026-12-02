// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { AsyncLocalStorage } from 'node:async_hooks';

import { sessions } from '@adatechnology/meta-whatsapp-module';
import type { ConversationModeChange, FlowRunnerErrorDetails, MetaWhatsAppHooks, RealtimeNotifierInterface } from '@adatechnology/meta-whatsapp-contracts';
import { and, eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { REALTIME_EVENT, type RealtimeHub } from '@/infra/http/realtimeHub';
import type { ActivationMessenger } from '@/modules/guests/guestActivationBot.service';
import type { ContactsRepository } from '@/modules/contacts/contacts.repository';
import { setBotLocale } from '@/modules/bot/shared/botLocale';
import { AUDIT_ACTION, recordAudit } from '@/modules/staff/shared/audit';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';
import { maskPhone } from '@/shared/logging/redact';

import { isYearOnlyAnswer } from '@/shared/time/dateRangeText';
import { expireIdleFlow } from '@/modules/bot/flowTimeout/flowTimeout';
import { settleContactLanguage } from './contactLanguage';
import { DATE_QUESTION_NODES } from './flows/botFlows.constant';

const logger = createLogger('whatsapp');
const CONVERSATION_CHANNEL_PREFIX = 'conv:';

// IP of the staff request that triggered a mode change; the module hook has no access to the request.
const requestIp = new AsyncLocalStorage<string>();

export function runWithRequestIp<TResult>(params: { readonly ip: string; readonly run: () => Promise<TResult> }): Promise<TResult> {
  return requestIp.run(params.ip, params.run);
}

// Module events go to `conv:<number>`; the panel listens per tenant with the session id.
export function createRealtimeBridge(params: { readonly database: Database; readonly realtimeHub: RealtimeHub }): RealtimeNotifierInterface {
  async function publish(whatsappNumber: string): Promise<void> {
    const rows = await params.database.select({ id: sessions.id, companyId: sessions.companyId, whatsappNumber: sessions.whatsappNumber }).from(sessions)
      .where(eq(sessions.whatsappNumber, whatsappNumber));
    for (const row of rows) {
      params.realtimeHub.publish({ tenantId: row.companyId, event: REALTIME_EVENT.CONVERSATION, payload: { conversationId: row.id, whatsappNumber: row.whatsappNumber } });
    }
  }
  return {
    emit(channel) {
      if (!channel.startsWith(CONVERSATION_CHANNEL_PREFIX)) return;
      publish(channel.slice(CONVERSATION_CHANNEL_PREFIX.length))
        .catch((error: unknown) => logger.error('realtime bridge failed', { error: describeError(error) }));
    },
  };
}

const AUDIT_BY_KIND: Partial<Record<ConversationModeChange['kind'], (typeof AUDIT_ACTION)[keyof typeof AUDIT_ACTION]>> = {
  takeover: AUDIT_ACTION.CONVERSATION_TAKEN_OVER,
  release: AUDIT_ACTION.CONVERSATION_RELEASED,
};

export type WhatsAppHooksDependencies = {
  readonly database: Database;
  readonly contactsRepository: ContactsRepository;
  // The module is built after its hooks, so the queue action is handed over lazily.
  readonly requestHuman: (params: { readonly companyId: string; readonly whatsappNumber: string }) => Promise<void>;
  // The robot lost the reply: the customer gets the contingency text and the team is called (once per customer message).
  readonly replyContingency: (params: { readonly companyId: string; readonly whatsappNumber: string }) => Promise<void>;
  // The contact (or the flow) asked for a person: the team is told with the conversation id, never the number.
  readonly onHumanRequested?: (params: { readonly companyId: string; readonly conversationId: string; readonly occurredAt: Date }) => Promise<void>;
  // Runs before the bot: answers phone confirmations and the "foi você?" prompt itself (true = handled, the flow must not run).
  readonly interceptInbound?: ((params: { readonly companyId: string; readonly whatsappNumber: string; readonly text?: string | undefined; readonly buttonId?: string | undefined; readonly messenger: ActivationMessenger }) => Promise<boolean>) | undefined;
  readonly messenger?: ActivationMessenger | undefined;
  // Ties the conversation to the ad click or site visit it came from (the code in the greeting, or Meta's referral); best effort, never blocks the bot.
  readonly recordAttribution?: ((params: { readonly companyId: string; readonly whatsappNumber: string; readonly sessionId: string | undefined; readonly message: unknown; readonly text: string | undefined }) => Promise<void>) | undefined;
  // The kind answer to a date question that got only a year; it does not count as an invalid answer.
  readonly renderYearOnlyDateReply?: ((params: { readonly companyId: string }) => Promise<string>) | undefined;
  // Minutes a conversation may stop in the middle of a flow before the next message starts the robot over (0 = never).
  readonly flowTimeoutMinutesOf?: ((companyId: string) => Promise<number>) | undefined;
  readonly ingestMedia: (media: { readonly companyId: string; readonly messageId: string; readonly sourceMediaId: string; readonly mimeType: string; readonly filename?: string }) => Promise<void>;
};

// `text` and `validate-answer` fall back to a default and the contact still gets an answer; the other stages lost the reply.
const REPLY_KEPT_STAGES: readonly FlowRunnerErrorDetails['stage'][] = ['text', 'validate-answer'];

export function createWhatsAppHooks(dependencies: WhatsAppHooksDependencies): MetaWhatsAppHooks {
  const { database, contactsRepository } = dependencies;

  // The SDK only reports a failed send after its retries ran out (`details.send.attempts`), so reaching here means the contact got no reply.
  // Without this the team only learns of it from the log: the contact waits and nobody sees it in the panel.
  async function surfaceLostReply(details: FlowRunnerErrorDetails): Promise<void> {
    const [session] = await database.select({ id: sessions.id }).from(sessions)
      .where(and(eq(sessions.companyId, details.companyId), eq(sessions.whatsappNumber, details.whatsappNumber)));
    await recordAudit({
      executor: database, tenantId: details.companyId, actorId: undefined, actorKind: 'system', action: AUDIT_ACTION.BOT_REPLY_FAILED,
      targetKind: 'conversation', targetId: session?.id, metadata: { stage: details.stage, flowKey: details.flowKey, nodeId: details.nodeId, ...(details.send ?? {}) },
    });
    if (details.stage !== 'handoff') await dependencies.requestHuman({ companyId: details.companyId, whatsappNumber: details.whatsappNumber });
    await dependencies.replyContingency({ companyId: details.companyId, whatsappNumber: details.whatsappNumber });
  }

  async function announceHumanRequest(change: ConversationModeChange): Promise<void> {
    const [session] = await database.select({ id: sessions.id }).from(sessions)
      .where(and(eq(sessions.companyId, change.companyId), eq(sessions.whatsappNumber, change.whatsappNumber)));
    if (session) await dependencies.onHumanRequested?.({ companyId: change.companyId, conversationId: session.id, occurredAt: change.occurredAt });
  }

  return {
    onMessageReceived: async (message, receivedSession, contact) => {
      let session = receivedSession;
      const text = message.text?.body;
      const buttonId = message.interactive?.button_reply?.id;
      if ((session.flowKey || session.currentNodeId) && dependencies.flowTimeoutMinutesOf) {
        const timeoutMinutes = await dependencies.flowTimeoutMinutesOf(session.companyId);
        const hasExpired = await expireIdleFlow({ database, sessionId: session.id, timeoutMinutes, now: new Date() });
        if (hasExpired) session = { ...session, flowKey: null, currentNodeId: null };
      }
      await dependencies.recordAttribution?.({ companyId: session.companyId, whatsappNumber: session.whatsappNumber, sessionId: session.id, message, text });
      const contactRow = await contactsRepository.upsert({
        executor: database, tenantId: session.companyId, phone: session.whatsappNumber, name: contact?.profileName, isInternationalDigits: true,
      });
      setBotLocale(await settleContactLanguage({
        contactsRepository, executor: database, tenantId: session.companyId, contact: contactRow, text, replyId: buttonId ?? message.interactive?.list_reply?.id,
      }));
      if (text && session.currentNodeId && DATE_QUESTION_NODES.has(session.currentNodeId) && isYearOnlyAnswer(text) && dependencies.renderYearOnlyDateReply && dependencies.messenger) {
        await dependencies.messenger.sendText({ companyId: session.companyId, whatsappNumber: session.whatsappNumber, text: await dependencies.renderYearOnlyDateReply({ companyId: session.companyId }) });
        return { outcome: 'handled' };
      }
      if ((text || buttonId) && dependencies.interceptInbound && dependencies.messenger) {
        const isHandled = await dependencies.interceptInbound({ companyId: session.companyId, whatsappNumber: session.whatsappNumber, text, buttonId, messenger: dependencies.messenger })
          .catch((error: unknown) => { logger.error('phone activation interception failed', { error: describeError(error) }); return false; });
        if (isHandled) return { outcome: 'handled' };
      }
      return { outcome: 'continue' };
    },
    onConversationModeChanged: async (change) => {
      if (change.kind === 'human-requested' && dependencies.onHumanRequested) await announceHumanRequest(change);
      const action = AUDIT_BY_KIND[change.kind];
      if (!action) return;
      const [session] = await database.select({ id: sessions.id }).from(sessions)
        .where(and(eq(sessions.companyId, change.companyId), eq(sessions.whatsappNumber, change.whatsappNumber)));
      await recordAudit({
        executor: database, tenantId: change.companyId, actorId: change.actorId ?? undefined, ip: requestIp.getStore(),
        ...(change.actorId ? {} : { actorKind: 'system' as const }),
        action, targetKind: 'conversation', targetId: session?.id,
      });
    },
    onFlowRunnerError: (error, details) => {
      logger.error('flow runner failed', {
        stage: details.stage, flowKey: details.flowKey, nodeId: details.nodeId, contact: maskPhone(details.whatsappNumber), error: describeError(error),
      });
      if (REPLY_KEPT_STAGES.includes(details.stage)) return;
      return surfaceLostReply(details).catch((surfaceError: unknown) => {
        logger.error('could not surface the lost reply to the team', { stage: details.stage, error: describeError(surfaceError) });
      });
    },
    // The Meta download link expires: copy the file into the product's storage right away; a failure is logged without the contact.
    onMediaReceived: async (media) => {
      await dependencies.ingestMedia({ companyId: media.companyId, messageId: media.messageId, sourceMediaId: media.sourceMediaId, mimeType: media.mimeType, ...(media.filename ? { filename: media.filename } : {}) })
        .catch((error: unknown) => logger.error('inbound media was not stored', { contact: maskPhone(media.whatsappNumber), error: describeError(error) }));
    },
    onInboundEffectRejected: (details) => {
      logger.warn('inbound effect rejected by Meta', { kind: details.kind, code: details.code });
    },
  };
}
