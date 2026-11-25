// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { randomUUID } from 'node:crypto';

import { and, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';

import type { Environment } from '@/config/environment';
import type { Database } from '@/infra/database/connection';
import { advanceOrders, contacts, conversations, inboundMessages, messages } from '@/infra/database/schema';
import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { DomainError, ValidationError } from '@/shared/errors/AppError';
import { ERROR_CODES } from '@/shared/errors/codes';
import { normalizePhone } from '@/shared/text/formatters';
import { createLogger } from '@/shared/logging/logger';

import type { ConversationsService } from './conversations.service';
import type { InboundProcessor } from './inboundProcessor';
import { parseWebhookPayload, verifyChallengeToken, verifyWebhookSignature } from './whatsappWebhook';

const logger = createLogger('whatsapp.webhook');
const invalidSignatureLimiter = createRateLimiter({ limit: 30, windowMs: 60_000 });
const DELIVERY_STATUS_RANK: Readonly<Record<string, number>> = { pending: 0, sent: 1, delivered: 2, read: 3, failed: 4 };
const SIMULATOR_HISTORY_LIMIT = 200;

class InvalidWebhookSignatureError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.INVALID_WEBHOOK_SIGNATURE, message: 'Assinatura inválida', status: 401 });
  }
}

class SimulatorDisabledError extends DomainError {
  constructor() {
    super({ code: ERROR_CODES.SIMULATOR_DISABLED, message: 'O simulador está desligado neste ambiente', status: 404 });
  }
}

export type WhatsAppRoutesDependencies = {
  readonly environment: Environment;
  readonly database: Database;
  readonly inboundProcessor: InboundProcessor;
  readonly conversationsService: ConversationsService;
  readonly tenantsService: TenantsService;
  readonly isSimulator: boolean;
};

export function buildWhatsAppRoutes(dependencies: WhatsAppRoutesDependencies): RouteDefinition[] {
  return [...buildWebhookRoutes(dependencies), ...buildSimulatorRoutes(dependencies)];
}

function buildWebhookRoutes(dependencies: WhatsAppRoutesDependencies): RouteDefinition[] {
  const { environment, database, inboundProcessor, tenantsService } = dependencies;
  const appSecret = environment.META_APP_SECRET;
  const verifyToken = environment.META_VERIFY_TOKEN;
  if (dependencies.isSimulator || !appSecret || !verifyToken) return [];
  return [
    defineRoute({
      method: 'GET', path: '/v1/webhooks/whatsapp', auth: ROUTE_AUTH.PUBLIC, tag: 'WhatsApp', summary: 'Verificação do webhook (Meta)',
      handler: async (context) => {
        const mode = context.url.searchParams.get('hub.mode');
        const challenge = context.url.searchParams.get('hub.challenge') ?? '';
        const isValid = mode === 'subscribe' && verifyChallengeToken({ expected: verifyToken, received: context.url.searchParams.get('hub.verify_token') });
        if (!isValid) return { response: new Response('forbidden', { status: 403 }) };
        return { response: new Response(challenge, { headers: { 'content-type': 'text/plain; charset=utf-8' } }) };
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/webhooks/whatsapp', auth: ROUTE_AUTH.PUBLIC, tag: 'WhatsApp', summary: 'Mensagens recebidas (Meta)',
      handler: async (context) => {
        if (!verifyWebhookSignature({ rawBody: context.rawBody, signatureHeader: context.request.headers.get('x-hub-signature-256'), appSecret })) {
          invalidSignatureLimiter.consume(context.ip);
          throw new InvalidWebhookSignatureError();
        }
        const { inbound, statuses } = parseWebhookPayload({ payload: safeJson(context.rawBody), phoneNumberId: environment.META_PHONE_NUMBER_ID });
        const tenant = await tenantsService.findBySlug(environment.DEFAULT_TENANT_SLUG);
        for (const item of inbound) {
          await inboundProcessor.enqueue({ tenantId: tenant.id, waMessageId: item.waMessageId, payload: item });
        }
        for (const status of statuses) {
          const rank = DELIVERY_STATUS_RANK[status.status];
          if (rank === undefined) continue;
          await database.execute(sql`UPDATE messages SET delivery_status = ${status.status} WHERE wa_message_id = ${status.waMessageId}
            AND COALESCE(CASE delivery_status WHEN 'pending' THEN 0 WHEN 'sent' THEN 1 WHEN 'delivered' THEN 2 WHEN 'read' THEN 3 WHEN 'failed' THEN 4 END, -1) < ${rank}`);
        }
        logger.info('webhook processed', { messages: inbound.length, statuses: statuses.length, failedStatuses: statuses.filter((status) => status.status === 'failed').length });
        void inboundProcessor.trigger();
        return { data: { received: inbound.length } };
      },
    }),
  ];
}

function safeJson(rawBody: string): unknown {
  try {
    return JSON.parse(rawBody);
  } catch {
    throw new ValidationError('JSON inválido');
  }
}

const simulatorMessageSchema = z.object({
  phone: z.string().trim().min(8).max(20),
  name: z.string().trim().min(1).max(120),
  text: z.string().trim().min(1).max(1000).optional(),
  replyId: z.string().min(1).max(200).optional(),
  replyTitle: z.string().min(1).max(100).optional(),
}).refine((value) => Boolean(value.text) !== Boolean(value.replyId), { message: 'Envie um texto ou uma opção' });

function buildSimulatorRoutes(dependencies: WhatsAppRoutesDependencies): RouteDefinition[] {
  const { database, inboundProcessor, conversationsService } = dependencies;
  const permission = PERMISSION.SIMULATOR_USE;
  const ensureEnabled = (): void => { if (!dependencies.isSimulator) throw new SimulatorDisabledError(); };
  const phoneOf = (raw: string): string => {
    const phone = normalizePhone(raw);
    if (!phone) throw new ValidationError('Telefone inválido');
    return phone;
  };
  async function historyFor(params: { tenantId: string; phone: string }) {
    const [row] = await database.select({ id: conversations.id }).from(conversations).innerJoin(contacts, eq(contacts.id, conversations.contactId))
      .where(and(eq(conversations.tenantId, params.tenantId), eq(contacts.phone, params.phone)));
    if (!row) return null;
    return { conversationId: row.id, messages: await conversationsService.messages({ tenantId: params.tenantId, conversationId: row.id, limit: SIMULATOR_HISTORY_LIMIT }) };
  }
  return [
    defineRoute({
      method: 'POST', path: '/v1/simulator/messages', auth: ROUTE_AUTH.STAFF, permission, tag: 'Simulador', summary: 'Enviar mensagem como cliente',
      bodySchema: simulatorMessageSchema,
      handler: async (context) => {
        ensureEnabled();
        const { tenantId } = actorOf(context);
        const phone = phoneOf(context.body.phone);
        const input = context.body.replyId
          ? { kind: 'reply' as const, replyId: context.body.replyId, title: context.body.replyTitle ?? context.body.replyId }
          : { kind: 'text' as const, text: context.body.text ?? '' };
        const displayText = input.kind === 'reply' ? input.title : input.text;
        await inboundProcessor.enqueue({ tenantId, waMessageId: `sim-in-${randomUUID()}`, payload: { phone, profileName: context.body.name, input, displayText } });
        await inboundProcessor.trigger();
        return { data: await historyFor({ tenantId, phone }) };
      },
    }),
    defineRoute({
      method: 'GET', path: '/v1/simulator/conversations', auth: ROUTE_AUTH.STAFF, permission, tag: 'Simulador', summary: 'Conversa de teste',
      querySchema: z.object({ phone: z.string().min(8).max(20) }),
      handler: async (context) => {
        ensureEnabled();
        return { data: await historyFor({ tenantId: actorOf(context).tenantId, phone: phoneOf(context.query.phone) }) };
      },
    }),
    defineRoute({
      method: 'DELETE', path: '/v1/simulator/conversations', auth: ROUTE_AUTH.STAFF, permission, tag: 'Simulador', summary: 'Reiniciar conversa de teste',
      querySchema: z.object({ phone: z.string().min(8).max(20) }),
      handler: async (context) => {
        ensureEnabled();
        const { tenantId } = actorOf(context);
        const phone = phoneOf(context.query.phone);
        await database.transaction(async (transaction) => {
          const rows = await transaction.select({ id: conversations.id }).from(conversations).innerJoin(contacts, eq(contacts.id, conversations.contactId))
            .where(and(eq(conversations.tenantId, tenantId), eq(contacts.phone, phone)));
          const ids = rows.map((row) => row.id);
          if (ids.length === 0) return;
          await transaction.update(advanceOrders).set({ conversationId: null }).where(inArray(advanceOrders.conversationId, ids));
          await transaction.delete(messages).where(inArray(messages.conversationId, ids));
          await transaction.delete(inboundMessages).where(and(eq(inboundMessages.tenantId, tenantId), eq(inboundMessages.phone, phone)));
          await transaction.delete(conversations).where(inArray(conversations.id, ids));
        });
        return { status: 204 };
      },
    }),
  ];
}
