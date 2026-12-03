// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { messages, sessions, type SessionRow } from '@adatechnology/meta-whatsapp-module';
import { users } from '@adatechnology/user-module/schema';
import { and, desc, eq, ilike, isNotNull, lt, or, sql, type SQL } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { contacts } from '@/infra/database/schema';
import type { ActorParams } from '@/modules/tenants/tenants.service';
import { AUDIT_ACTION, recordAudit } from '@/modules/staff/shared/audit';
import { NotFoundError } from '@/shared/errors/AppError';
import { canonicalPhone, canonicalPhoneSql } from '@/shared/text/formatters';

import {
  isWindowOpen, toConversationSummary, toMessagePayload, toQueuedMessagePayload, toVisibleContext,
  type ConversationSummaryView, type MessagePayloadView,
} from './conversationViews';
import { withSummaryDetails } from './conversationSummaryDetails';
import { FLOW_KEY } from './starterFlows';
import { findDeliveredMessage } from './resilience/staffOutboundQueue';
import { ConversationNotInHumanModeError, IdempotencyKeyReusedError, OutboundMessageNotFailedError, WhatsAppWindowClosedError } from './whatsapp.errors';
import { runWithRequestIp } from './whatsappHooks';
import type { WhatsAppModule } from './whatsappModule';

const LIST_LIMIT = 200;
const START_STATE = 'start';
export type StaffReplyResult = { readonly message: MessagePayloadView; readonly isNew: boolean };
type TenantConversation = { readonly tenantId: string; readonly conversationId: string };

const lastContent = sql<string | null>`(select m.content from ${messages} m where m.session_id = ${sessions}.id order by m.created_at desc limit 1)`;
const lastDirection = sql<string | null>`(select m.direction from ${messages} m where m.session_id = ${sessions}.id order by m.created_at desc limit 1)`;
const unread = sql<number>`(select count(*)::int from ${messages} m where m.session_id = ${sessions}.id and m.direction = 'inbound'
  and (${sessions}.last_agent_read_at is null or m.created_at > ${sessions}.last_agent_read_at))`;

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

  private get outbound() {
    return this.dependencies.whatsapp.outbound;
  }

  async list(params: { readonly tenantId: string; readonly waitingHuman?: boolean | undefined; readonly search?: string | undefined }): Promise<ConversationSummaryView[]> {
    const conditions: (SQL | undefined)[] = [eq(sessions.companyId, params.tenantId)];
    if (params.waitingHuman) conditions.push(and(eq(sessions.mode, 'bot'), isNotNull(sessions.humanRequestedAt)));
    const search = params.search?.trim();
    if (search) conditions.push(searchCondition(search));
    const rows = await this.summaryQuery().where(and(...conditions)).orderBy(desc(sessions.lastActivity)).limit(LIST_LIMIT);
    return rows.map(toConversationSummary);
  }

  async summary(params: TenantConversation): Promise<ConversationSummaryView> {
    const [row] = await this.summaryQuery().where(and(eq(sessions.companyId, params.tenantId), eq(sessions.id, params.conversationId)));
    if (!row) throw new NotFoundError('Conversa');
    return toConversationSummary(row);
  }

  async context(params: TenantConversation): Promise<Record<string, unknown>> {
    const session = await this.findSession(params);
    const context = toVisibleContext(session.context);
    return withSummaryDetails({ database: this.dependencies.database, tenantId: params.tenantId, context, whatsappNumber: session.whatsappNumber });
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
    const delivered = rows.reverse().map((row) => toMessagePayload({ row: row.message, agentName: row.staffName }));
    if (params.before || params.beforeId) return delivered;
    return [...delivered, ...(await this.undeliveredReplies(params))];
  }

  // Panel replies still waiting, being retried or failed are the newest messages: they ride on the first page only.
  private async undeliveredReplies(params: TenantConversation): Promise<MessagePayloadView[]> {
    const jobs = await this.outbound.listUndelivered({ tenantId: params.tenantId, sessionId: params.conversationId });
    const now = new Date();
    return Promise.all(jobs.map(async (job) => toQueuedMessagePayload({ job, agentName: await this.agentNameOf(job.actorId), now })));
  }

  private async agentNameOf(userId: string | null): Promise<string | null> {
    if (userId === null) return null;
    const [staff] = await this.database.select({ name: users.name }).from(users).where(eq(users.id, userId));
    return staff?.name ?? null;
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

  async sendStaffMessage(params: ActorParams & { readonly conversationId: string; readonly text: string; readonly idempotencyKey?: string | undefined }): Promise<StaffReplyResult> {
    const session = await this.findSession(params);
    if (session.mode !== 'human') throw new ConversationNotInHumanModeError();
    return this.sendStaffText({ ...params, session });
  }

  async replyToContact(params: ActorParams & { readonly phone: string; readonly text: string }): Promise<{ message: MessagePayloadView; conversationId: string | null }> {
    const session = await this.sessionForPhone({ tenantId: params.tenantId, phone: params.phone });
    if (!session) throw new WhatsAppWindowClosedError();
    const { message } = await this.sendStaffText({ ...params, session });
    return { message, conversationId: session.id };
  }

  // An approved WhatsApp template to a contact whose 24 h window is closed: only ever a staff action, charged by Meta.
  async sendTemplateToContact(params: ActorParams & {
    readonly phone: string; readonly templateName: string; readonly languageCode: string; readonly bodyParameters: readonly string[];
    readonly renderedBody: string;
    readonly audit: { readonly targetKind: string; readonly targetId: string };
  }): Promise<{ conversationId: string | null }> {
    const existing = await this.sessionForPhone({ tenantId: params.tenantId, phone: params.phone });
    const whatsappNumber = existing?.whatsappNumber ?? params.phone.replace(/\D/g, '');
    await this.module.conversations.send.sendTemplate({
      companyId: params.tenantId, whatsappNumber, templateName: params.templateName, languageCode: params.languageCode,
      bodyParameters: [...params.bodyParameters], renderedBody: params.renderedBody, sender: 'agent', agentUserId: params.actorId, startState: 'start',
    });
    // The guest's answer goes to the team that called, never to the robot.
    await runWithRequestIp({
      ip: params.ip,
      run: () => this.module.conversations.takeover.execute({ companyId: params.tenantId, whatsappNumber, agentUserId: params.actorId }),
    });
    await recordAudit({
      executor: this.database, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip, action: AUDIT_ACTION.CONVERSATION_TEMPLATE_SENT,
      targetKind: params.audit.targetKind, targetId: params.audit.targetId, metadata: { templateName: params.templateName },
    });
    const session = existing ?? await this.sessionForPhone({ tenantId: params.tenantId, phone: params.phone });
    return { conversationId: session?.id ?? null };
  }

  // An approved template the system sends by itself (no staff actor): the conversation stays with the robot, and the message shows in the transcript.
  async sendSystemTemplate(params: {
    readonly tenantId: string; readonly phone: string; readonly templateName: string; readonly languageCode: string;
    readonly bodyParameters: readonly string[]; readonly renderedBody: string;
  }): Promise<void> {
    const existing = await this.sessionForPhone({ tenantId: params.tenantId, phone: params.phone });
    await this.module.conversations.send.sendTemplate({
      companyId: params.tenantId, whatsappNumber: existing?.whatsappNumber ?? params.phone.replace(/\D/g, ''), templateName: params.templateName, languageCode: params.languageCode,
      bodyParameters: [...params.bodyParameters], renderedBody: params.renderedBody, sender: 'bot', startState: 'start',
    });
  }

  // Free text the system sends by itself, only inside the 24 h window (the caller checked it): the robot's voice, no staff actor.
  async sendSystemText(params: { readonly tenantId: string; readonly phone: string; readonly body: string }): Promise<void> {
    const existing = await this.sessionForPhone({ tenantId: params.tenantId, phone: params.phone });
    await this.module.conversations.send.sendText({
      companyId: params.tenantId, whatsappNumber: existing?.whatsappNumber ?? params.phone.replace(/\D/g, ''), body: params.body, sender: 'bot', startState: 'start',
    });
  }

  // "Reenviar": a failed panel reply goes back to the queue (audited) and is tried at once.
  async resendStaffMessage(params: ActorParams & { readonly conversationId: string; readonly messageId: string }): Promise<MessagePayloadView> {
    const session = await this.findSession(params);
    const job = await this.outbound.findJob({ tenantId: params.tenantId, jobId: params.messageId });
    if (!job || job.sessionId !== session.id) throw new NotFoundError('Mensagem');
    if (!isWindowOpen({ lastInboundAt: session.lastInboundAt, now: new Date() })) throw new WhatsAppWindowClosedError();
    const isRequeued = await this.outbound.requeueFailed({ tenantId: params.tenantId, jobId: job.id, actorId: params.actorId, ip: params.ip });
    if (!isRequeued) throw new OutboundMessageNotFailedError();
    return this.deliverNow({ tenantId: params.tenantId, jobId: job.id });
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

  // Durable first (persisted, idempotent by the client key), then tried at once so the panel still answers in one request.
  private async sendStaffText(params: ActorParams & { readonly session: SessionRow; readonly text: string; readonly idempotencyKey?: string | undefined }): Promise<StaffReplyResult> {
    if (!isWindowOpen({ lastInboundAt: params.session.lastInboundAt, now: new Date() })) throw new WhatsAppWindowClosedError();
    const queued = await this.outbound.enqueue({
      tenantId: params.tenantId, session: params.session, actorId: params.actorId, body: params.text.trim(), idempotencyKey: params.idempotencyKey,
    });
    if (queued.sessionId !== params.session.id) throw new IdempotencyKeyReusedError();
    if (queued.isNew) await this.outbound.attemptNow(queued.job.id);
    return { message: await this.deliverNow({ tenantId: params.tenantId, jobId: queued.job.id, attempt: false }), isNew: queued.isNew };
  }

  // The panel view of a reply: the transcript row once it went out, the queue state before that.
  private async deliverNow(params: { readonly tenantId: string; readonly jobId: string; readonly attempt?: boolean }): Promise<MessagePayloadView> {
    if (params.attempt !== false) await this.outbound.attemptNow(params.jobId);
    const job = await this.outbound.findJob(params);
    if (!job) throw new NotFoundError('Mensagem');
    const agentName = await this.agentNameOf(job.actorId);
    const row = job.messageId ? await findDeliveredMessage({ database: this.database, messageId: job.messageId }) : undefined;
    return row ? toMessagePayload({ row, agentName }) : toQueuedMessagePayload({ job, agentName, now: new Date() });
  }
}
