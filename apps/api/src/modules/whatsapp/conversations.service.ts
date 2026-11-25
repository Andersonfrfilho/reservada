// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { messages, sessions, type SessionRow } from '@adatechnology/meta-whatsapp-module';
import { WindowExpiredError } from '@adatechnology/meta-whatsapp-contracts';
import { and, desc, eq, ilike, isNotNull, isNull, lt, or, sql, type SQL } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { contacts, staffUsers } from '@/infra/database/schema';
import type { ActorParams } from '@/modules/tenants/tenants.service';
import { NotFoundError } from '@/shared/errors/AppError';

import {
  buildCollectedSummary, isWindowOpen, toConversationSummary, toMessageView, WHATSAPP_WINDOW_MS,
  type ConversationDetail, type ConversationSummary, type MessageView, type PanelMode,
} from './conversationViews';
import { FLOW_KEY } from './starterFlows';
import { ConversationNotInHumanModeError, WhatsAppSendFailedError, WhatsAppWindowClosedError } from './whatsapp.errors';
import { runWithRequestIp } from './whatsappHooks';
import type { WhatsAppModule } from './whatsappModule';

const LIST_LIMIT = 200;
const START_STATE = 'start';
type TenantConversation = { readonly tenantId: string; readonly conversationId: string };

const lastContent = sql<string | null>`(select m.content from ${messages} m where m.session_id = ${sessions}.id order by m.created_at desc limit 1)`;
const unread = sql<number>`(select count(*)::int from ${messages} m where m.session_id = ${sessions}.id and m.direction = 'inbound'
  and (${sessions}.last_agent_read_at is null or m.created_at > ${sessions}.last_agent_read_at))`;
const MODE_PRIORITY = sql`CASE WHEN ${sessions.mode} = 'human' THEN 1 WHEN ${sessions.humanRequestedAt} IS NOT NULL THEN 0 ELSE 2 END`;

function modeCondition(mode: PanelMode): SQL | undefined {
  if (mode === 'human') return eq(sessions.mode, 'human');
  if (mode === 'waiting_human') return and(eq(sessions.mode, 'bot'), isNotNull(sessions.humanRequestedAt));
  return and(eq(sessions.mode, 'bot'), isNull(sessions.humanRequestedAt));
}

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

  async list(params: { readonly tenantId: string; readonly mode?: PanelMode | undefined; readonly search?: string | undefined }): Promise<ConversationSummary[]> {
    const conditions: (SQL | undefined)[] = [eq(sessions.companyId, params.tenantId)];
    if (params.mode) conditions.push(modeCondition(params.mode));
    const search = params.search?.trim();
    if (search) conditions.push(searchCondition(search));
    const rows = await this.summaryQuery().where(and(...conditions)).orderBy(MODE_PRIORITY, desc(sessions.lastActivity)).limit(LIST_LIMIT);
    const now = new Date();
    return rows.map((row) => toConversationSummary({ row, now }));
  }

  async detail(params: TenantConversation): Promise<ConversationDetail> {
    const [row] = await this.summaryQuery().where(and(eq(sessions.companyId, params.tenantId), eq(sessions.id, params.conversationId)));
    if (!row) throw new NotFoundError('Conversa');
    const lastInboundAt = row.session.lastInboundAt;
    return {
      ...toConversationSummary({ row, now: new Date() }),
      collectedSummary: buildCollectedSummary(row.session.context),
      windowClosesAt: lastInboundAt ? new Date(lastInboundAt.getTime() + WHATSAPP_WINDOW_MS).toISOString() : null,
    };
  }

  // Newest page first, returned in chronological order (the module's listByConversation returns the oldest N).
  async messages(params: TenantConversation & { readonly before?: string | undefined; readonly limit: number }): Promise<MessageView[]> {
    await this.findSession(params);
    const conditions = [eq(messages.companyId, params.tenantId), eq(messages.sessionId, params.conversationId)];
    if (params.before) conditions.push(lt(messages.createdAt, new Date(params.before)));
    const rows = await this.database.select({ message: messages, staffName: staffUsers.name }).from(messages)
      .leftJoin(staffUsers, eq(staffUsers.id, messages.agentUserId))
      .where(and(...conditions)).orderBy(desc(messages.createdAt), desc(messages.id)).limit(params.limit);
    return rows.reverse().map((row) => toMessageView({ row: row.message, staffName: row.staffName }));
  }

  async takeover(params: ActorParams & { readonly conversationId: string }): Promise<ConversationDetail> {
    const session = await this.findSession(params);
    await runWithRequestIp({
      ip: params.ip,
      run: () => this.module.conversations.takeover.execute({ companyId: params.tenantId, whatsappNumber: session.whatsappNumber, agentUserId: params.actorId }),
    });
    return this.detail(params);
  }

  async release(params: ActorParams & { readonly conversationId: string }): Promise<ConversationDetail> {
    const session = await this.findSession(params);
    const target = { companyId: params.tenantId, whatsappNumber: session.whatsappNumber };
    await runWithRequestIp({ ip: params.ip, run: () => this.module.conversations.release.execute({ ...target, actorId: params.actorId }) });
    if (isWindowOpen({ lastInboundAt: session.lastInboundAt, now: new Date() })) {
      await this.module.flows?.runner?.start({ ...target, flowKey: FLOW_KEY.RELEASED });
    }
    return this.detail(params);
  }

  async sendStaffMessage(params: ActorParams & { readonly conversationId: string; readonly text: string }): Promise<MessageView> {
    const session = await this.findSession(params);
    if (session.mode !== 'human') throw new ConversationNotInHumanModeError();
    return this.sendStaffText({ ...params, whatsappNumber: session.whatsappNumber });
  }

  async replyToContact(params: ActorParams & { readonly phone: string; readonly text: string }): Promise<{ message: MessageView; conversationId: string | null }> {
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
      .where(and(eq(sessions.companyId, params.tenantId), eq(sessions.whatsappNumber, params.phone)));
    return row;
  }

  async findSession(params: TenantConversation): Promise<SessionRow> {
    const [row] = await this.database.select().from(sessions)
      .where(and(eq(sessions.companyId, params.tenantId), eq(sessions.id, params.conversationId)));
    if (!row) throw new NotFoundError('Conversa');
    return row;
  }

  private summaryQuery() {
    return this.database
      .select({ session: sessions, contactId: contacts.id, contactName: contacts.name, staffName: staffUsers.name, lastContent, unread })
      .from(sessions)
      .leftJoin(contacts, and(eq(contacts.tenantId, sessions.companyId), eq(contacts.phone, sessions.whatsappNumber)))
      .leftJoin(staffUsers, eq(staffUsers.id, sessions.assignedUserId))
      .$dynamic();
  }

  private async sendStaffText(params: ActorParams & { readonly whatsappNumber: string; readonly text: string }): Promise<MessageView> {
    const row = await this.module.conversations.send.sendText({
      companyId: params.tenantId, whatsappNumber: params.whatsappNumber, body: params.text.trim(),
      sender: 'agent', agentUserId: params.actorId, startState: START_STATE,
    }).catch((error: unknown) => {
      if (error instanceof WindowExpiredError) throw new WhatsAppWindowClosedError();
      throw new WhatsAppSendFailedError();
    });
    if (!row) throw new NotFoundError('Mensagem');
    const [staff] = await this.database.select({ name: staffUsers.name }).from(staffUsers).where(eq(staffUsers.id, params.actorId));
    return toMessageView({ row, staffName: staff?.name ?? null });
  }
}
