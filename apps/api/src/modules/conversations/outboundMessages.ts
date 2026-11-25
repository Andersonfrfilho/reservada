// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { eq, sql } from 'drizzle-orm';

import type { Database, DatabaseExecutor } from '@/infra/database/connection';
import { contacts, conversations, messages } from '@/infra/database/schema';
import type { OutgoingMessage } from '@/modules/bot/engine/engine.types';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';

import type { MessageSender } from './messageSender';

const logger = createLogger('conversations.outbound');
const MAXIMUM_DELIVERY_ATTEMPTS = 5;
const RETRY_GRACE_SECONDS = 30;
const RETRY_BATCH_SIZE = 20;
const INBOUND_PAYLOAD_RETENTION_DAYS = 7;
const MESSAGE_RETENTION_DAYS = 365;

type RetryRow = { id: string; conversationId: string; kind: string; body: string; payload: Record<string, unknown>; createdAt: unknown };

function toOutgoingMessage(row: RetryRow): OutgoingMessage | undefined {
  const options = Array.isArray(row.payload['options']) ? (row.payload['options'] as { id: string; title: string; description?: string }[]) : [];
  if (row.kind === 'text') return { kind: 'text', body: row.body };
  if (row.kind === 'buttons') return { kind: 'buttons', body: row.body, options };
  if (row.kind === 'list') return { kind: 'list', body: row.body, buttonText: String(row.payload['buttonText'] ?? 'Ver opções'), options };
  return undefined;
}

export const DELIVERY_STATUS = { PENDING: 'pending', SENT: 'sent', FAILED: 'failed', DELIVERED: 'delivered', READ: 'read' } as const;
export const MESSAGE_AUTHOR = { CONTACT: 'contact', BOT: 'bot', STAFF: 'staff' } as const;

export type PersistOutboundParams = {
  readonly executor: DatabaseExecutor;
  readonly tenantId: string;
  readonly conversationId: string;
  readonly author: 'bot' | 'staff';
  readonly staffId?: string | undefined;
  readonly message: OutgoingMessage;
};

export type PendingOutbound = { readonly id: string; readonly message: OutgoingMessage };

export class OutboundMessages {
  constructor(private readonly database: Database, private readonly sender: MessageSender) {}

  get isSimulator(): boolean {
    return this.sender.isSimulator;
  }

  async persist(params: PersistOutboundParams): Promise<PendingOutbound> {
    const { message } = params;
    const payload = message.kind === 'text' ? {} : message.kind === 'list'
      ? { options: message.options, buttonText: message.buttonText }
      : { options: message.options };
    const [row] = await params.executor.insert(messages).values({
      tenantId: params.tenantId,
      conversationId: params.conversationId,
      direction: 'outbound',
      author: params.author,
      staffId: params.staffId ?? null,
      kind: message.kind,
      body: message.body,
      payload,
      deliveryStatus: DELIVERY_STATUS.PENDING,
      createdAt: sql`clock_timestamp()`,
    }).returning({ id: messages.id });
    await params.executor.update(conversations).set({ lastMessageAt: new Date() }).where(eq(conversations.id, params.conversationId));
    if (!row) throw new Error('outbound message not persisted');
    return { id: row.id, message };
  }

  async deliver(params: { readonly to: string; readonly pending: readonly PendingOutbound[] }): Promise<boolean> {
    let isAllSent = true;
    for (const item of params.pending) {
      const isSent = await this.deliverOne({ to: params.to, item });
      isAllSent &&= isSent;
    }
    return isAllSent;
  }

  async retryUndelivered(): Promise<number> {
    const rows = await this.database.execute(sql`
      UPDATE messages SET delivery_attempts = delivery_attempts + 1
      WHERE id IN (
        SELECT id FROM messages
        WHERE direction = 'outbound' AND wa_message_id IS NULL AND delivery_status IN ('pending', 'failed')
          AND delivery_attempts < ${MAXIMUM_DELIVERY_ATTEMPTS}
          AND created_at < now() - make_interval(secs => ${RETRY_GRACE_SECONDS}) AND created_at > now() - interval '24 hours'
        ORDER BY created_at LIMIT ${RETRY_BATCH_SIZE} FOR UPDATE SKIP LOCKED
      )
      RETURNING id, conversation_id AS "conversationId", kind, body, payload, created_at AS "createdAt"
    `) as unknown as RetryRow[];
    const ordered = [...rows].sort((left, right) => String(left.createdAt).localeCompare(String(right.createdAt)));
    for (const row of ordered) {
      const [contact] = await this.database.select({ phone: contacts.phone }).from(conversations)
        .innerJoin(contacts, eq(contacts.id, conversations.contactId)).where(eq(conversations.id, row.conversationId));
      const message = toOutgoingMessage(row);
      if (contact && message) await this.deliverOne({ to: contact.phone, item: { id: row.id, message }, isRetry: true });
    }
    return rows.length;
  }

  async purgeExpired(): Promise<void> {
    await this.database.execute(sql`UPDATE inbound_messages SET payload = '{}'::jsonb
      WHERE processed_at < now() - make_interval(days => ${INBOUND_PAYLOAD_RETENTION_DAYS}) AND payload <> '{}'::jsonb`);
    await this.database.delete(messages).where(sql`${messages.createdAt} < now() - make_interval(days => ${MESSAGE_RETENTION_DAYS})`);
  }

  private async deliverOne(params: { readonly to: string; readonly item: PendingOutbound; readonly isRetry?: boolean }): Promise<boolean> {
    try {
      const { waMessageId } = await this.sender.send({ to: params.to, message: params.item.message });
      await this.database.update(messages).set({
        waMessageId, deliveryStatus: DELIVERY_STATUS.SENT,
        ...(params.isRetry ? {} : { deliveryAttempts: sql`${messages.deliveryAttempts} + 1` }),
      }).where(eq(messages.id, params.item.id));
      return true;
    } catch (error) {
      logger.error('whatsapp send failed', { messageId: params.item.id, isRetry: params.isRetry === true, error: describeError(error) });
      await this.database.update(messages).set({
        deliveryStatus: DELIVERY_STATUS.FAILED,
        ...(params.isRetry ? {} : { deliveryAttempts: sql`${messages.deliveryAttempts} + 1` }),
      }).where(eq(messages.id, params.item.id));
      return false;
    }
  }
}
