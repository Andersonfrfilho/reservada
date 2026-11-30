// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import type { RealtimeHub } from '@/infra/http/realtimeHub';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';
import { UnauthenticatedError } from '@/shared/errors/AppError';

import type { ConversationsService } from './conversations.service';

const TAG = 'Conversas';
const MAXIMUM_PAGE = 200;
// The conversations-ui sends `before` as a timestamp in milliseconds; ISO is accepted too.
const beforeSchema = z.union([z.string().datetime(), z.string().regex(/^\d{10,}$/).transform((milliseconds) => new Date(Number(milliseconds)).toISOString())]);

const idempotencyKeySchema = z.string().trim().min(8).max(100);
const IDEMPOTENCY_HEADER = 'idempotency-key';

function idempotencyKeyOf(request: Request): string | undefined {
  const parsed = idempotencyKeySchema.safeParse(request.headers.get(IDEMPOTENCY_HEADER) ?? undefined);
  return parsed.success ? parsed.data : undefined;
}

export type ConversationsRoutesDependencies = {
  readonly conversationsService: ConversationsService;
  readonly realtimeHub: RealtimeHub;
};

export function buildConversationsRoutes({ conversationsService, realtimeHub }: ConversationsRoutesDependencies): RouteDefinition[] {
  const permission = PERMISSION.CONVERSATIONS_MANAGE;
  const conversationId = (params: Readonly<Record<string, string>>): string => params['id'] ?? '';
  return [
    defineRoute({
      method: 'GET', path: '/v1/conversations', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Listar conversas',
      querySchema: z.object({ waitingHuman: z.enum(['true', 'false']).optional(), search: z.string().max(100).optional() }),
      handler: async (context) => ({
        data: await conversationsService.list({ tenantId: actorOf(context).tenantId, waitingHuman: context.query.waitingHuman === 'true', search: context.query.search }),
      }),
    }),
    defineRoute({
      method: 'GET', path: '/v1/conversations/:id', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Resumo da conversa',
      handler: async (context) => ({ data: await conversationsService.summary({ tenantId: actorOf(context).tenantId, conversationId: conversationId(context.params) }) }),
    }),
    defineRoute({
      method: 'GET', path: '/v1/conversations/:id/context', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Respostas que o robô guardou',
      handler: async (context) => ({ data: await conversationsService.context({ tenantId: actorOf(context).tenantId, conversationId: conversationId(context.params) }) }),
    }),
    defineRoute({
      method: 'GET', path: '/v1/conversations/:id/messages', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Mensagens da conversa',
      querySchema: z.object({ before: beforeSchema.optional(), beforeId: z.string().uuid().optional(), limit: z.coerce.number().int().min(1).max(MAXIMUM_PAGE).default(50) }),
      handler: async (context) => ({
        data: await conversationsService.messages({ tenantId: actorOf(context).tenantId, conversationId: conversationId(context.params), ...context.query }),
      }),
    }),
    defineRoute({
      method: 'POST', path: '/v1/conversations/:id/takeover', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Assumir a conversa',
      handler: async (context) => ({ data: await conversationsService.takeover({ ...actorOf(context), conversationId: conversationId(context.params) }) }),
    }),
    defineRoute({
      method: 'POST', path: '/v1/conversations/:id/release', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Devolver ao robô',
      handler: async (context) => ({ data: await conversationsService.release({ ...actorOf(context), conversationId: conversationId(context.params) }) }),
    }),
    defineRoute({
      method: 'POST', path: '/v1/conversations/:id/messages', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Responder pelo WhatsApp',
      // `clientMessageId` (or the `Idempotency-Key` header) is chosen per reply by the client: a repeated POST answers 200 with the same message, never a second send.
      bodySchema: z.object({ text: z.string().trim().min(1, 'Escreva a mensagem').max(1000), clientMessageId: idempotencyKeySchema.optional() }),
      handler: async (context) => {
        const result = await conversationsService.sendStaffMessage({
          ...actorOf(context), conversationId: conversationId(context.params), text: context.body.text,
          idempotencyKey: context.body.clientMessageId ?? idempotencyKeyOf(context.request),
        });
        return { status: result.isNew ? 201 : 200, data: result.message };
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/conversations/:id/messages/:messageId/resend', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Reenviar uma resposta que não foi enviada',
      handler: async (context) => ({
        data: await conversationsService.resendStaffMessage({ ...actorOf(context), conversationId: conversationId(context.params), messageId: context.params['messageId'] ?? '' }),
      }),
    }),
    defineRoute({
      method: 'POST', path: '/v1/conversations/:id/read', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Marcar como lida',
      handler: async (context) => {
        await conversationsService.markRead({ tenantId: actorOf(context).tenantId, conversationId: conversationId(context.params) });
        return { status: 204 };
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/realtime/tickets', auth: ROUTE_AUTH.STAFF, tag: TAG, summary: 'Ticket para o canal em tempo real',
      handler: async (context) => ({ data: { ticket: realtimeHub.issueTicket(actorOf(context).tenantId) } }),
    }),
    defineRoute({
      method: 'GET', path: '/v1/realtime/stream', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Eventos em tempo real (SSE)',
      querySchema: z.object({ ticket: z.string().min(10).max(100) }),
      handler: async (context) => {
        const tenantId = realtimeHub.redeemTicket(context.query.ticket);
        if (!tenantId) throw new UnauthenticatedError('Ticket inválido ou expirado');
        return { response: realtimeHub.openStream(tenantId) };
      },
    }),
  ];
}
