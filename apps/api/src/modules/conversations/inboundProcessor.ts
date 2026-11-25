// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq, isNull, sql } from 'drizzle-orm';

import type { Database, Transaction } from '@/infra/database/connection';
import { conversations, inboundMessages, messages } from '@/infra/database/schema';
import { REALTIME_EVENT, type RealtimeHub } from '@/infra/http/realtimeHub';
import { runConversationStep } from '@/modules/bot/engine/conversationEngine';
import type { InboundInput } from '@/modules/bot/engine/engine.types';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';

import type { BotRuntime, CreatedRecord } from './botRuntime';
import type { ContactsRepository } from './contacts.repository';
import { MESSAGE_AUTHOR, type OutboundMessages, type PendingOutbound } from './outboundMessages';

const logger = createLogger('conversations.inbound');
const BATCH_SIZE = 20;
const POLL_INTERVAL_MS = 5_000;
const MAXIMUM_ATTEMPTS = 20;
const MAXIMUM_BACKOFF_SECONDS = 3_600;
const PURGE_INTERVAL_MS = 60 * 60 * 1000;

export type InboundPayload = {
  readonly phone: string;
  readonly profileName?: string | undefined;
  readonly input: InboundInput;
  readonly displayText: string;
};

export type EnqueueParams = {
  readonly tenantId: string;
  readonly waMessageId: string;
  readonly payload: InboundPayload;
};

export type InboundProcessorDependencies = {
  readonly database: Database;
  readonly tenantsService: TenantsService;
  readonly contactsRepository: ContactsRepository;
  readonly botRuntime: BotRuntime;
  readonly outbound: OutboundMessages;
  readonly realtimeHub: RealtimeHub;
  readonly now?: () => Date;
};

type InboundRow = typeof inboundMessages.$inferSelect;
type ProcessOutcome = { readonly tenantId: string; readonly conversationId: string; readonly phone: string; readonly pending: PendingOutbound[]; readonly created: CreatedRecord[] };

export class InboundProcessor {
  private timer: ReturnType<typeof setInterval> | undefined;
  private draining: Promise<void> = Promise.resolve();
  private lastPurgeAt = 0;

  constructor(private readonly dependencies: InboundProcessorDependencies) {}

  async enqueue(params: EnqueueParams): Promise<string | undefined> {
    const [row] = await this.dependencies.database.insert(inboundMessages).values({
      tenantId: params.tenantId,
      waMessageId: params.waMessageId,
      phone: params.payload.phone,
      payload: params.payload as unknown as Record<string, unknown>,
    }).onConflictDoNothing({ target: inboundMessages.waMessageId }).returning({ id: inboundMessages.id });
    return row?.id;
  }

  start(): void {
    this.timer = setInterval(() => this.trigger(), POLL_INTERVAL_MS);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
  }

  trigger(): Promise<void> {
    this.draining = this.draining.then(() => this.drainOnce()).catch((error: unknown) => {
      logger.error('inbound drain failed', { errorName: error instanceof Error ? error.name : 'unknown' });
    });
    return this.draining;
  }

  private async drainOnce(): Promise<void> {
    const claimed = await this.claimBatch();
    for (const row of claimed) await this.processRow(row);
    await this.dependencies.outbound.retryUndelivered();
    if (Date.now() - this.lastPurgeAt < PURGE_INTERVAL_MS) return;
    this.lastPurgeAt = Date.now();
    await this.dependencies.outbound.purgeExpired();
  }

  private async claimBatch(): Promise<InboundRow[]> {
    const { database } = this.dependencies;
    return database.execute(sql`
      UPDATE inbound_messages SET attempts = attempts + 1,
        next_attempt_at = now() + make_interval(secs => LEAST(${MAXIMUM_BACKOFF_SECONDS}, 5 * power(2, attempts)))
      WHERE id IN (
        SELECT id FROM inbound_messages AS candidate
        WHERE processed_at IS NULL AND next_attempt_at <= now() AND attempts < ${MAXIMUM_ATTEMPTS}
          AND NOT EXISTS (
            SELECT 1 FROM inbound_messages AS earlier
            WHERE earlier.tenant_id = candidate.tenant_id AND earlier.phone = candidate.phone AND earlier.processed_at IS NULL
              AND earlier.attempts < ${MAXIMUM_ATTEMPTS} AND earlier.received_at < candidate.received_at
          )
        ORDER BY received_at LIMIT ${BATCH_SIZE} FOR UPDATE SKIP LOCKED
      )
      RETURNING id, tenant_id AS "tenantId", wa_message_id AS "waMessageId", phone, payload, attempts,
        next_attempt_at AS "nextAttemptAt", processed_at AS "processedAt", last_error AS "lastError", received_at AS "receivedAt"
    `) as unknown as Promise<InboundRow[]>;
  }

  private async processRow(row: InboundRow): Promise<void> {
    try {
      const outcome = await this.dependencies.database.transaction((transaction) => this.processInTransaction({ transaction, row }));
      if (outcome) await this.afterCommit(outcome);
    } catch (error) {
      logger.error('inbound processing failed', { inboundId: row.id, attempts: row.attempts, error: describeError(error) });
      await this.dependencies.database.update(inboundMessages)
        .set({ lastError: describeError(error) })
        .where(eq(inboundMessages.id, row.id));
    }
  }

  private async processInTransaction(params: { readonly transaction: Transaction; readonly row: InboundRow }): Promise<ProcessOutcome | undefined> {
    const { transaction, row } = params;
    const payload = row.payload as unknown as InboundPayload;
    await transaction.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`${row.tenantId}:${row.phone}`}))`);
    const [fresh] = await transaction.select({ processedAt: inboundMessages.processedAt }).from(inboundMessages)
      .where(and(eq(inboundMessages.id, row.id), isNull(inboundMessages.processedAt)));
    if (!fresh) return undefined;
    const tenant = await this.dependencies.tenantsService.findById(row.tenantId);
    const contact = await this.dependencies.contactsRepository.upsert({
      executor: transaction, tenantId: tenant.id, phone: payload.phone, name: payload.profileName, isInternationalDigits: true,
    });
    const { conversation, isNew } = await findOrCreateConversation({ transaction, tenantId: tenant.id, contactId: contact.id });
    const now = this.dependencies.now?.() ?? new Date();
    await transaction.insert(messages).values({
      tenantId: tenant.id, conversationId: conversation.id, direction: 'inbound', author: MESSAGE_AUTHOR.CONTACT,
      kind: payload.input.kind === 'reply' ? 'interactive_reply' : payload.input.kind, body: payload.displayText,
      payload: payload.input.kind === 'reply' ? { replyId: payload.input.replyId } : {}, waMessageId: row.waMessageId,
      createdAt: sql`clock_timestamp()`,
    }).onConflictDoNothing();
    await transaction.update(conversations).set({ lastInboundAt: now, lastMessageAt: now, unreadCount: sql`${conversations.unreadCount} + 1` })
      .where(eq(conversations.id, conversation.id));
    const created: CreatedRecord[] = [];
    const context = await this.dependencies.botRuntime.buildContext({ executor: transaction, tenant, contact, conversationId: conversation.id, isFirstContact: isNew, now, created });
    const result = await runConversationStep({
      input: payload.input, state: conversation.state, data: conversation.collectedData, context, mode: conversation.mode as 'bot',
    });
    const pending: PendingOutbound[] = [];
    if (result) {
      await transaction.update(conversations).set({
        state: result.state,
        collectedData: result.data,
        ...(result.mode ? { mode: result.mode } : {}),
        ...(result.handoffReason ? { handoffRequestedAt: now, handoffReason: result.handoffReason } : {}),
        ...(result.mode === 'bot' ? { handoffRequestedAt: null, handoffReason: null } : {}),
      }).where(eq(conversations.id, conversation.id));
      for (const message of result.replies) {
        pending.push(await this.dependencies.outbound.persist({ executor: transaction, tenantId: tenant.id, conversationId: conversation.id, author: 'bot', message }));
      }
    }
    await transaction.update(inboundMessages).set({ processedAt: now, lastError: null }).where(eq(inboundMessages.id, row.id));
    return { tenantId: tenant.id, conversationId: conversation.id, phone: contact.phone, pending, created };
  }

  private async afterCommit(outcome: ProcessOutcome): Promise<void> {
    const { realtimeHub, outbound } = this.dependencies;
    realtimeHub.publish({ tenantId: outcome.tenantId, event: REALTIME_EVENT.CONVERSATION, payload: { conversationId: outcome.conversationId } });
    for (const record of outcome.created) {
      const event = record.kind === 'order' ? REALTIME_EVENT.ORDER : REALTIME_EVENT.RESERVATION;
      realtimeHub.publish({ tenantId: outcome.tenantId, event, payload: { id: record.id } });
    }
    if (outcome.pending.length === 0) return;
    await outbound.deliver({ to: outcome.phone, pending: outcome.pending });
    realtimeHub.publish({ tenantId: outcome.tenantId, event: REALTIME_EVENT.CONVERSATION, payload: { conversationId: outcome.conversationId } });
  }
}

async function findOrCreateConversation(params: {
  readonly transaction: Transaction;
  readonly tenantId: string;
  readonly contactId: string;
}): Promise<{ conversation: typeof conversations.$inferSelect; isNew: boolean }> {
  const [inserted] = await params.transaction.insert(conversations).values({ tenantId: params.tenantId, contactId: params.contactId })
    .onConflictDoNothing({ target: conversations.contactId }).returning();
  if (inserted) return { conversation: inserted, isNew: true };
  const [existing] = await params.transaction.select().from(conversations).where(eq(conversations.contactId, params.contactId)).for('update');
  if (!existing) throw new Error('conversation not found after conflict');
  return { conversation: existing, isNew: false };
}
