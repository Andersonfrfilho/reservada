// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { eq, sql } from 'drizzle-orm';

import type { Database, DatabaseExecutor } from '@/infra/database/connection';
import { conversations, messages } from '@/infra/database/schema';
import type { OutgoingMessage } from '@/modules/bot/engine/engine.types';
import { createLogger } from '@/shared/logging/logger';

import type { MessageSender } from './messageSender';

const logger = createLogger('conversations.outbound');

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

  private async deliverOne(params: { readonly to: string; readonly item: PendingOutbound }): Promise<boolean> {
    try {
      const { waMessageId } = await this.sender.send({ to: params.to, message: params.item.message });
      await this.database.update(messages).set({ waMessageId, deliveryStatus: DELIVERY_STATUS.SENT }).where(eq(messages.id, params.item.id));
      return true;
    } catch (error) {
      logger.error('whatsapp send failed', { messageId: params.item.id, errorName: error instanceof Error ? error.name : 'unknown' });
      await this.database.update(messages).set({ deliveryStatus: DELIVERY_STATUS.FAILED }).where(eq(messages.id, params.item.id));
      return false;
    }
  }
}
