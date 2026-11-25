// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, asc, desc, eq, ilike, inArray, lt, or, sql, type SQL } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { contacts, conversations, messages, staffUsers } from '@/infra/database/schema';
import { REALTIME_EVENT, type RealtimeHub } from '@/infra/http/realtimeHub';
import type { BotSettingsService } from '@/modules/bot/botSettings.service';
import { menuMessage, say } from '@/modules/bot/engine/commonReplies';
import type { BotContext, OutgoingMessage } from '@/modules/bot/engine/engine.types';
import { textMessage } from '@/modules/bot/engine/messageBuilders';
import { AUDIT_ACTION, recordAudit } from '@/modules/staff/shared/audit';
import type { ActorParams, TenantsService } from '@/modules/tenants/tenants.service';
import { DomainError, NotFoundError } from '@/shared/errors/AppError';
import { ERROR_CODES } from '@/shared/errors/codes';

import type { ContactsRepository } from './contacts.repository';
import {
  buildCollectedSummary, isWindowOpen, toConversationSummary, toMessageView, WHATSAPP_WINDOW_MS,
  type ConversationSummary, type MessageView,
} from './conversationViews';
import type { OutboundMessages } from './outboundMessages';

export class ConversationNotInHumanModeError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.CONVERSATION_NOT_IN_HUMAN_MODE, message: 'Assuma a conversa antes de responder', status: 409 });
  }
}

export class WhatsAppWindowClosedError extends DomainError {
  constructor() {
    super({
      code: ERROR_CODES.WHATSAPP_WINDOW_CLOSED,
      message: 'Já passaram 24 h da última mensagem do cliente. Pela regra da Meta, só dá para escrever com um modelo aprovado.',
      status: 409,
    });
  }
}

export type ConversationDetail = ConversationSummary & {
  readonly collectedSummary: { label: string; value: string }[];
  readonly windowClosesAt: string | null;
};

type TenantConversation = { readonly tenantId: string; readonly conversationId: string };
type ConversationRow = typeof conversations.$inferSelect;
const MODE_PRIORITY = sql`CASE ${conversations.mode} WHEN 'waiting_human' THEN 0 WHEN 'human' THEN 1 ELSE 2 END`;

export type ConversationsServiceDependencies = {
  readonly database: Database;
  readonly outbound: OutboundMessages;
  readonly realtimeHub: RealtimeHub;
  readonly botSettings: BotSettingsService;
  readonly tenantsService: TenantsService;
  readonly contactsRepository: ContactsRepository;
};

export class ConversationsService {
  constructor(private readonly dependencies: ConversationsServiceDependencies) {}

  private get database(): Database {
    return this.dependencies.database;
  }

  async list(params: { readonly tenantId: string; readonly mode?: string | undefined; readonly search?: string | undefined }): Promise<ConversationSummary[]> {
    const conditions: SQL[] = [eq(conversations.tenantId, params.tenantId)];
    if (params.mode) conditions.push(eq(conversations.mode, params.mode));
    const search = params.search?.trim();
    if (search) {
      const digits = search.replace(/\D/g, '');
      const searchConditions = [ilike(contacts.name, `%${search.replace(/[%_\\]/g, (character) => `\\${character}`)}%`)];
      if (digits.length >= 3) searchConditions.push(ilike(contacts.phone, `%${digits}%`));
      conditions.push(or(...searchConditions) as SQL);
    }
    const rows = await this.database.select({ conversation: conversations, contact: contacts, staffName: staffUsers.name })
      .from(conversations).innerJoin(contacts, eq(contacts.id, conversations.contactId))
      .leftJoin(staffUsers, eq(staffUsers.id, conversations.assignedStaffId))
      .where(and(...conditions)).orderBy(MODE_PRIORITY, desc(conversations.lastMessageAt)).limit(200);
    const previews = await this.lastMessages(rows.map((row) => row.conversation.id));
    const now = new Date();
    return rows.map((row) => toConversationSummary({
      conversation: row.conversation, contact: row.contact, lastMessage: previews.get(row.conversation.id), now,
      assignedStaff: row.conversation.assignedStaffId && row.staffName ? { id: row.conversation.assignedStaffId, name: row.staffName } : null,
    }));
  }

  async detail(params: TenantConversation): Promise<ConversationDetail> {
    const [row] = await this.database.select({ conversation: conversations, contact: contacts, staffName: staffUsers.name })
      .from(conversations).innerJoin(contacts, eq(contacts.id, conversations.contactId))
      .leftJoin(staffUsers, eq(staffUsers.id, conversations.assignedStaffId))
      .where(and(eq(conversations.tenantId, params.tenantId), eq(conversations.id, params.conversationId)));
    if (!row) throw new NotFoundError('Conversa');
    const previews = await this.lastMessages([row.conversation.id]);
    const summary = toConversationSummary({
      conversation: row.conversation, contact: row.contact, lastMessage: previews.get(row.conversation.id), now: new Date(),
      assignedStaff: row.conversation.assignedStaffId && row.staffName ? { id: row.conversation.assignedStaffId, name: row.staffName } : null,
    });
    const lastInboundAt = row.conversation.lastInboundAt;
    return {
      ...summary,
      collectedSummary: buildCollectedSummary({ data: row.conversation.collectedData, handoffReason: row.conversation.handoffReason }),
      windowClosesAt: lastInboundAt ? new Date(lastInboundAt.getTime() + WHATSAPP_WINDOW_MS).toISOString() : null,
    };
  }

  async messages(params: TenantConversation & { readonly before?: string | undefined; readonly limit: number }): Promise<MessageView[]> {
    await this.findRow(params);
    const conditions = [eq(messages.tenantId, params.tenantId), eq(messages.conversationId, params.conversationId)];
    if (params.before) conditions.push(lt(messages.createdAt, new Date(params.before)));
    const rows = await this.database.select({ message: messages, staffName: staffUsers.name }).from(messages)
      .leftJoin(staffUsers, eq(staffUsers.id, messages.staffId))
      .where(and(...conditions)).orderBy(desc(messages.createdAt), desc(messages.id)).limit(params.limit);
    return rows.reverse().map((row) => toMessageView({ row: row.message, staffName: row.staffName }));
  }

  async takeover(params: ActorParams & { readonly conversationId: string }): Promise<ConversationDetail> {
    await this.findRow(params);
    await this.database.update(conversations).set({ mode: 'human', assignedStaffId: params.actorId })
      .where(and(eq(conversations.tenantId, params.tenantId), eq(conversations.id, params.conversationId)));
    await recordAudit({
      executor: this.database, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip,
      action: AUDIT_ACTION.CONVERSATION_TAKEN_OVER, targetKind: 'conversation', targetId: params.conversationId,
    });
    this.publish(params);
    return this.detail(params);
  }

  async release(params: ActorParams & { readonly conversationId: string }): Promise<ConversationDetail> {
    const conversation = await this.findRow(params);
    await this.database.update(conversations).set({
      mode: 'bot', state: 'menu', collectedData: {}, assignedStaffId: null, handoffRequestedAt: null, handoffReason: null,
    }).where(eq(conversations.id, conversation.id));
    await recordAudit({
      executor: this.database, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip,
      action: AUDIT_ACTION.CONVERSATION_RELEASED, targetKind: 'conversation', targetId: params.conversationId,
    });
    if (isWindowOpen({ lastInboundAt: conversation.lastInboundAt, now: new Date() })) {
      const context = await this.minimalBotContext({ tenantId: params.tenantId, contactId: conversation.contactId });
      await this.sendAs({ conversation, author: 'bot', messages: [textMessage(say({ context, key: 'released_by_staff' })), menuMessage(context)] });
    }
    this.publish(params);
    return this.detail(params);
  }

  async sendStaffMessage(params: ActorParams & { readonly conversationId: string; readonly text: string }): Promise<MessageView> {
    const conversation = await this.findRow(params);
    if (conversation.mode !== 'human') throw new ConversationNotInHumanModeError();
    return this.sendStaffText({ ...params, conversation });
  }

  async replyToContact(params: ActorParams & { readonly phone: string; readonly text: string }): Promise<{ message: MessageView; conversationId: string }> {
    const contact = await this.dependencies.contactsRepository.upsert({ executor: this.database, tenantId: params.tenantId, phone: params.phone });
    await this.database.insert(conversations).values({ tenantId: params.tenantId, contactId: contact.id })
      .onConflictDoNothing({ target: conversations.contactId });
    const [conversation] = await this.database.select().from(conversations).where(eq(conversations.contactId, contact.id));
    if (!conversation) throw new NotFoundError('Conversa');
    const message = await this.sendStaffText({ ...params, conversation });
    return { message, conversationId: conversation.id };
  }

  async windowStateForPhone(params: { readonly tenantId: string; readonly phone: string }): Promise<{ conversationId: string | null; isWindowOpen: boolean }> {
    const [row] = await this.database.select({ id: conversations.id, lastInboundAt: conversations.lastInboundAt }).from(conversations)
      .innerJoin(contacts, eq(contacts.id, conversations.contactId))
      .where(and(eq(conversations.tenantId, params.tenantId), eq(contacts.phone, params.phone)));
    if (!row) return { conversationId: null, isWindowOpen: false };
    return { conversationId: row.id, isWindowOpen: isWindowOpen({ lastInboundAt: row.lastInboundAt, now: new Date() }) };
  }

  async markRead(params: TenantConversation): Promise<void> {
    await this.database.update(conversations).set({ unreadCount: 0 })
      .where(and(eq(conversations.tenantId, params.tenantId), eq(conversations.id, params.conversationId)));
    this.publish(params);
  }

  async findRow(params: TenantConversation): Promise<ConversationRow> {
    const [row] = await this.database.select().from(conversations)
      .where(and(eq(conversations.tenantId, params.tenantId), eq(conversations.id, params.conversationId)));
    if (!row) throw new NotFoundError('Conversa');
    return row;
  }

  private async sendStaffText(params: ActorParams & { readonly conversation: ConversationRow; readonly text: string }): Promise<MessageView> {
    if (!isWindowOpen({ lastInboundAt: params.conversation.lastInboundAt, now: new Date() })) throw new WhatsAppWindowClosedError();
    const [pending] = await this.sendAs({ conversation: params.conversation, author: 'staff', staffId: params.actorId, messages: [textMessage(params.text.trim())] });
    this.publish({ tenantId: params.tenantId, conversationId: params.conversation.id });
    const [row] = await this.database.select({ message: messages, staffName: staffUsers.name }).from(messages)
      .leftJoin(staffUsers, eq(staffUsers.id, messages.staffId)).where(eq(messages.id, pending?.id ?? ''));
    if (!row) throw new NotFoundError('Mensagem');
    return toMessageView({ row: row.message, staffName: row.staffName });
  }

  private async sendAs(params: {
    readonly conversation: ConversationRow;
    readonly author: 'bot' | 'staff';
    readonly staffId?: string;
    readonly messages: readonly OutgoingMessage[];
  }): Promise<{ id: string }[]> {
    const { outbound } = this.dependencies;
    const [contact] = await this.database.select().from(contacts).where(eq(contacts.id, params.conversation.contactId));
    if (!contact) throw new NotFoundError('Contato');
    const pending = [];
    for (const message of params.messages) {
      pending.push(await outbound.persist({
        executor: this.database, tenantId: params.conversation.tenantId, conversationId: params.conversation.id,
        author: params.author, staffId: params.staffId, message,
      }));
    }
    await outbound.deliver({ to: contact.phone, pending });
    return pending;
  }

  private async minimalBotContext(params: { readonly tenantId: string; readonly contactId: string }): Promise<BotContext> {
    const { botSettings, tenantsService } = this.dependencies;
    const tenant = await tenantsService.findById(params.tenantId);
    const [contact] = await this.database.select().from(contacts).where(eq(contacts.id, params.contactId));
    const unavailable = async (): Promise<never> => { throw new Error('ports are not available outside the inbound flow'); };
    return {
      tenantName: tenant.name, timezone: tenant.timezone, businessHours: tenant.businessHours, now: new Date(),
      texts: await botSettings.loadTexts({ tenantId: tenant.id }),
      menuOptions: await botSettings.activeMenuOptions({ tenantId: tenant.id }),
      contactName: contact?.name ?? undefined, isFirstContact: false,
      ports: { listPackages: unavailable, listMenuItems: unavailable, listFaq: unavailable, createReservation: unavailable, createOrder: unavailable },
    };
  }

  private publish(params: TenantConversation): void {
    this.dependencies.realtimeHub.publish({ tenantId: params.tenantId, event: REALTIME_EVENT.CONVERSATION, payload: { conversationId: params.conversationId } });
  }

  private async lastMessages(conversationIds: readonly string[]): Promise<Map<string, string>> {
    if (conversationIds.length === 0) return new Map();
    const rows = await this.database.selectDistinctOn([messages.conversationId], { conversationId: messages.conversationId, body: messages.body })
      .from(messages).where(inArray(messages.conversationId, [...conversationIds]))
      .orderBy(asc(messages.conversationId), desc(messages.createdAt));
    return new Map(rows.map((row) => [row.conversationId, row.body]));
  }
}
