// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { messages, sessions, type SessionRow } from '@adatechnology/meta-whatsapp-module';
import { WindowExpiredError } from '@adatechnology/meta-whatsapp-contracts';
import { users } from '@adatechnology/user-module/schema';
import { and, desc, eq, ilike, isNotNull, lt, or, sql, type SQL } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { contacts } from '@/infra/database/schema';
import type { ActorParams } from '@/modules/tenants/tenants.service';
import { NotFoundError } from '@/shared/errors/AppError';
import { canonicalPhone, canonicalPhoneSql } from '@/shared/text/formatters';

import {
  isWindowOpen, toConversationSummary, toMessagePayload, toVisibleContext,
  type ConversationSummaryView, type MessagePayloadView,
} from './conversationViews';
import { FLOW_KEY } from './starterFlows';
import { ConversationNotInHumanModeError, WhatsAppSendFailedError, WhatsAppWindowClosedError } from './whatsapp.errors';
import { runWithRequestIp } from './whatsappHooks';
import type { WhatsAppModule } from './whatsappModule';

const LIST_LIMIT = 200;
const START_STATE = 'start';
type TenantConversation = { readonly tenantId: string; readonly conversationId: string };

const lastContent = sql<string | null>`(select m.content from ${messages} m where m.session_id = ${sessions}.id order by m.created_at desc limit 1)`;
const lastDirection = sql<string | null>`(select m.direction from ${messages} m where m.session_id = ${sessions}.id order by m.created_at desc limit 1)`;
const unread = sql<number>`(select count(*)::int from ${messages} m where m.session_id = ${sessions}.id and m.direction = 'inbound'
  and (${sessions}.last_agent_read_at is null or m.created_at > ${sessions}.last_agent_read_at))`;
const MODE_PRIORITY = sql`CASE WHEN ${sessions.mode} = 'human' THEN 1 WHEN ${sessions.humanRequestedAt} IS NOT NULL THEN 0 ELSE 2 END`;

function searchCondition(search: string): SQL | undefined {
  const digits = search.replace(/\D/g, '');
  const conditions = [ilike(contacts.name, `%${search.replace(/[%_\\]/g, (character) => `\\${character}`)}%`)];
  if (digits.length >= 3) conditions.push(ilike(sessions.whatsappNumber, `%${digits}%`));
  return or(...conditions);
}

export class ConversationsService {
  constructor(private readonly dependencies: { readonly database: Database; readonly whatsapp: WhatsAppModule }) {}

  private get database(): Database {
    return this.dependencies.database;
  }

  private get module() {
    return this.dependencies.whatsapp.module;
  }

  async list(params: { readonly tenantId: string; readonly waitingHuman?: boolean | undefined; readonly search?: string | undefined }): Promise<ConversationSummaryView[]> {
    const conditions: (SQL | undefined)[] = [eq(sessions.companyId, params.tenantId)];
    if (params.waitingHuman) conditions.push(and(eq(sessions.mode, 'bot'), isNotNull(sessions.humanRequestedAt)));
    const search = params.search?.trim();
    if (search) conditions.push(searchCondition(search));
    const rows = await this.summaryQuery().where(and(...conditions)).orderBy(MODE_PRIORITY, desc(sessions.lastActivity)).limit(LIST_LIMIT);
    return rows.map(toConversationSummary);
  }

  async summary(params: TenantConversation): Promise<ConversationSummaryView> {
    const [row] = await this.summaryQuery().where(and(eq(sessions.companyId, params.tenantId), eq(sessions.id, params.conversationId)));
    if (!row) throw new NotFoundError('Conversa');
    return toConversationSummary(row);
  }

  async context(params: TenantConversation): Promise<Record<string, unknown>> {
    return toVisibleContext((await this.findSession(params)).context);
  }

  // Newest page first, returned in chronological order (the module's listByConversation returns the oldest N).
  // `beforeId` is the exact (createdAt, id) cursor: messages that share a timestamp are never skipped between pages.
  // `before` alone (a millisecond timestamp, what the panel sends today) can skip siblings that share it.
  async messages(params: TenantConversation & { readonly before?: string | undefined; readonly beforeId?: string | undefined; readonly limit: number }): Promise<MessagePayloadView[]> {
    await this.findSession(params);
    const conditions: (SQL | undefined)[] = [eq(messages.companyId, params.tenantId), eq(messages.sessionId, params.conversationId)];
    if (params.beforeId) conditions.push(await this.olderThanMessage({ ...params, messageId: params.beforeId }));
    else if (params.before) conditions.push(lt(messages.createdAt, new Date(params.before)));
    const rows = await this.database.select({ message: messages, staffName: users.name }).from(messages)
      .leftJoin(users, eq(users.id, messages.agentUserId))
      .where(and(...conditions)).orderBy(desc(messages.createdAt), desc(messages.id)).limit(params.limit);
    return rows.reverse().map((row) => toMessagePayload({ row: row.message, agentName: row.staffName }));
  }

  async takeover(params: ActorParams & { readonly conversationId: string }): Promise<ConversationSummaryView> {
    const session = await this.findSession(params);
    await runWithRequestIp({
      ip: params.ip,
      run: () => this.module.conversations.takeover.execute({ companyId: params.tenantId, whatsappNumber: session.whatsappNumber, agentUserId: params.actorId }),
    });
    return this.summary(params);
  }

  async release(params: ActorParams & { readonly conversationId: string }): Promise<ConversationSummaryView> {
    const session = await this.findSession(params);
    const target = { companyId: params.tenantId, whatsappNumber: session.whatsappNumber };
    await runWithRequestIp({ ip: params.ip, run: () => this.module.conversations.release.execute({ ...target, actorId: params.actorId }) });
    if (isWindowOpen({ lastInboundAt: session.lastInboundAt, now: new Date() })) {
      await this.module.flows?.runner?.start({ ...target, flowKey: FLOW_KEY.RELEASED });
    }
    return this.summary(params);
  }

  async sendStaffMessage(params: ActorParams & { readonly conversationId: string; readonly text: string }): Promise<MessagePayloadView> {
    const session = await this.findSession(params);
    if (session.mode !== 'human') throw new ConversationNotInHumanModeError();
    return this.sendStaffText({ ...params, whatsappNumber: session.whatsappNumber });
  }

  async replyToContact(params: ActorParams & { readonly phone: string; readonly text: string }): Promise<{ message: MessagePayloadView; conversationId: string | null }> {
    const message = await this.sendStaffText({ ...params, whatsappNumber: params.phone });
    const session = await this.sessionForPhone({ tenantId: params.tenantId, phone: params.phone });
    return { message, conversationId: session?.id ?? null };
  }

  async windowStateForPhone(params: { readonly tenantId: string; readonly phone: string }): Promise<{ conversationId: string | null; isWindowOpen: boolean }> {
    const session = await this.sessionForPhone(params);
    if (!session) return { conversationId: null, isWindowOpen: false };
    return { conversationId: session.id, isWindowOpen: isWindowOpen({ lastInboundAt: session.lastInboundAt, now: new Date() }) };
  }

  async markRead(params: TenantConversation): Promise<void> {
    const session = await this.findSession(params);
    await this.module.conversations.repository.markRead(params.tenantId, session.whatsappNumber);
  }

  async sessionForPhone(params: { readonly tenantId: string; readonly phone: string }): Promise<SessionRow | undefined> {
    const [row] = await this.database.select().from(sessions)
      .where(and(eq(sessions.companyId, params.tenantId), sql`${canonicalPhoneSql(sessions.whatsappNumber)} = ${canonicalPhone(params.phone)}`))
      .orderBy(desc(sessions.updatedAt)).limit(1);
    return row;
  }

  async findSession(params: TenantConversation): Promise<SessionRow> {
    const [row] = await this.database.select().from(sessions)
      .where(and(eq(sessions.companyId, params.tenantId), eq(sessions.id, params.conversationId)));
    if (!row) throw new NotFoundError('Conversa');
    return row;
  }

  private async olderThanMessage(params: TenantConversation & { readonly messageId: string }): Promise<SQL | undefined> {
    const [cursor] = await this.database.select({ id: messages.id }).from(messages).where(and(
      eq(messages.companyId, params.tenantId), eq(messages.sessionId, params.conversationId), eq(messages.id, params.messageId),
    ));
    if (!cursor) throw new NotFoundError('Mensagem');
    // Compared in SQL: a JS Date keeps milliseconds and the column keeps microseconds, so siblings from the same instant would vanish.
    return sql`(${messages.createdAt}, ${messages.id}) < (select c.created_at, c.id from ${messages} c where c.id = ${params.messageId})`;
  }

  private summaryQuery() {
    return this.database
      .select({ session: sessions, contactName: contacts.name, lastContent, lastDirection, unread })
      .from(sessions)
      .leftJoin(contacts, and(eq(contacts.tenantId, sessions.companyId), eq(contacts.phone, sessions.whatsappNumber)))
      .$dynamic();
  }

  private async sendStaffText(params: ActorParams & { readonly whatsappNumber: string; readonly text: string }): Promise<MessagePayloadView> {
    const row = await this.module.conversations.send.sendText({
      companyId: params.tenantId, whatsappNumber: params.whatsappNumber, body: params.text.trim(),
      sender: 'agent', agentUserId: params.actorId, startState: START_STATE,
    }).catch((error: unknown) => {
      if (error instanceof WindowExpiredError) throw new WhatsAppWindowClosedError();
      throw new WhatsAppSendFailedError();
    });
    if (!row) throw new NotFoundError('Mensagem');
    const [staff] = await this.database.select({ name: users.name }).from(users).where(eq(users.id, params.actorId));
    return toMessagePayload({ row, agentName: staff?.name ?? null });
  }
}
