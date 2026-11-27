// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHmac } from 'node:crypto';

import { InvalidWebhookSignatureError as ModuleInvalidSignatureError, isPreviewContact, toPreviewContact } from '@adatechnology/meta-whatsapp-contracts';
import { and, eq, sql } from 'drizzle-orm';
import { z } from 'zod';

import type { Environment } from '@/config/environment';
import type { Database } from '@/infra/database/connection';
import { advanceOrders } from '@/infra/database/schema';
import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { ValidationError } from '@/shared/errors/AppError';
import { createLogger } from '@/shared/logging/logger';
import { normalizePhone } from '@/shared/text/formatters';

import type { ConversationsService } from './conversations.service';
import { conversationKeyOf } from './postgresInboundQueue';
import { InvalidWebhookSignatureError, SimulatorDisabledError } from './whatsapp.errors';
import type { WhatsAppModule } from './whatsappModule';

const logger = createLogger('whatsapp.webhook');
const invalidSignatureLimiter = createRateLimiter({ limit: 30, windowMs: 60_000 });
const SIMULATOR_HISTORY_LIMIT = 200;
const SIGNATURE_PREFIX = 'sha256=';

export type WhatsAppRoutesDependencies = {
  readonly environment: Environment;
  readonly database: Database;
  readonly whatsapp: WhatsAppModule;
  readonly conversationsService: ConversationsService;
  readonly tenantsService: TenantsService;
  readonly ensureBotFlows: (tenantId: string) => Promise<void>;
};

export function buildWhatsAppRoutes(dependencies: WhatsAppRoutesDependencies): RouteDefinition[] {
  return [...buildWebhookRoutes(dependencies), ...buildSimulatorRoutes(dependencies)];
}

function buildWebhookRoutes(dependencies: WhatsAppRoutesDependencies): RouteDefinition[] {
  const { environment, whatsapp, tenantsService } = dependencies;
  if (whatsapp.isSimulator) return [];
  return [
    defineRoute({
      method: 'GET', path: '/v1/webhooks/whatsapp', auth: ROUTE_AUTH.PUBLIC, tag: 'WhatsApp', summary: 'Verificação do webhook (Meta)',
      handler: async (context) => {
        const query = context.url.searchParams;
        try {
          const challenge = whatsapp.module.webhook.verifyChallenge({
            mode: query.get('hub.mode'), token: query.get('hub.verify_token'), challenge: query.get('hub.challenge'),
          });
          return { response: new Response(challenge, { headers: { 'content-type': 'text/plain; charset=utf-8' } }) };
        } catch {
          invalidSignatureLimiter.consume(context.ip);
          return { response: new Response('forbidden', { status: 403 }) };
        }
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/webhooks/whatsapp', auth: ROUTE_AUTH.PUBLIC, tag: 'WhatsApp', summary: 'Mensagens recebidas (Meta)',
      handler: async (context) => {
        const tenant = await tenantsService.findBySlug(environment.DEFAULT_TENANT_SLUG);
        await dependencies.ensureBotFlows(tenant.id);
        const result = await whatsapp.module.webhook.receive.execute({
          companyId: tenant.id, rawBody: context.rawBody, signatureHeader: context.request.headers.get('x-hub-signature-256'),
        }).catch((error: unknown) => {
          if (!(error instanceof ModuleInvalidSignatureError)) throw error;
          invalidSignatureLimiter.consume(context.ip);
          throw new InvalidWebhookSignatureError();
        });
        logger.info('webhook processed', {
          duplicate: result.duplicate, messages: result.messagesProcessed, statuses: result.statusesProcessed, ignored: result.ignoredForeignNumber,
        });
        whatsapp.worker.wake();
        return { data: { received: result.messagesProcessed } };
      },
    }),
  ];
}

const replySchema = z.object({ id: z.string().min(1).max(200), title: z.string().min(1).max(100) });
const previewNumberSchema = z.string().regex(/^0\d{8,19}$/, 'Número de teste inválido');
const simulatorCommandSchema = z.object({
  profileName: z.string().trim().min(1).max(120).optional(),
  command: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('text'), from: previewNumberSchema, text: z.string().trim().min(1).max(1000) }),
    z.object({ kind: z.literal('buttonReply'), from: previewNumberSchema, reply: replySchema }),
    z.object({ kind: z.literal('listReply'), from: previewNumberSchema, reply: replySchema }),
    z.object({ kind: z.literal('audio'), from: previewNumberSchema, mediaId: z.string().min(1).max(300) }),
    z.object({
      kind: z.literal('media'), from: previewNumberSchema, mediaType: z.enum(['image', 'video', 'audio', 'document', 'sticker']), mediaId: z.string().min(1).max(300),
      mimeType: z.string().max(128).optional(), filename: z.string().max(200).optional(), caption: z.string().max(1000).optional(),
    }),
  ]),
});

// Zod marks an absent optional field as `undefined`; the SDK's command type wants it missing.
function withoutUndefined<TCommand extends object>(command: TCommand): Parameters<WhatsAppModule['module']['webhook']['buildPreviewPayload']>[0] {
  return Object.fromEntries(Object.entries(command).filter(([, value]) => value !== undefined)) as Parameters<WhatsAppModule['module']['webhook']['buildPreviewPayload']>[0];
}

function buildSimulatorRoutes(dependencies: WhatsAppRoutesDependencies): RouteDefinition[] {
  const { database, whatsapp, conversationsService } = dependencies;
  const permission = PERMISSION.SIMULATOR_USE;
  const ensureEnabled = (): void => { if (!whatsapp.isSimulator) throw new SimulatorDisabledError(); };
  const previewNumberOf = (raw: string): string => {
    if (isPreviewContact(raw)) return previewNumberSchema.parse(raw);
    const phone = normalizePhone(raw);
    if (!phone) throw new ValidationError('Telefone inválido');
    return toPreviewContact(phone);
  };
  async function historyFor(params: { readonly tenantId: string; readonly whatsappNumber: string }) {
    const session = await conversationsService.sessionForPhone({ tenantId: params.tenantId, phone: params.whatsappNumber });
    if (!session) return [];
    return conversationsService.messages({ tenantId: params.tenantId, conversationId: session.id, limit: SIMULATOR_HISTORY_LIMIT });
  }
  return [
    defineRoute({
      method: 'POST', path: '/v1/simulator/inbound', auth: ROUTE_AUTH.STAFF, permission, tag: 'Simulador', summary: 'Mensagem do cliente de teste (ponte do simulador)',
      bodySchema: simulatorCommandSchema,
      handler: async (context) => {
        ensureEnabled();
        const { tenantId } = actorOf(context);
        const { command, profileName } = context.body;
        const whatsappNumber = command.from;
        await dependencies.ensureBotFlows(tenantId);
        const payload = whatsapp.module.webhook.buildPreviewPayload(withoutUndefined(command), profileName ? { profileName } : undefined);
        const rawBody = JSON.stringify(payload);
        const signatureHeader = `${SIGNATURE_PREFIX}${createHmac('sha256', whatsapp.appSecret).update(rawBody).digest('hex')}`;
        await whatsapp.module.webhook.receive.execute({ companyId: tenantId, rawBody, signatureHeader });
        await whatsapp.worker.drain();
        return { data: await historyFor({ tenantId, whatsappNumber }) };
      },
    }),
    defineRoute({
      method: 'GET', path: '/v1/simulator/conversations', auth: ROUTE_AUTH.STAFF, permission, tag: 'Simulador', summary: 'Mensagens da conversa de teste',
      querySchema: z.object({ phone: z.string().min(8).max(20) }),
      handler: async (context) => {
        ensureEnabled();
        return { data: await historyFor({ tenantId: actorOf(context).tenantId, whatsappNumber: previewNumberOf(context.query.phone) }) };
      },
    }),
    defineRoute({
      method: 'DELETE', path: '/v1/simulator/conversations', auth: ROUTE_AUTH.STAFF, permission, tag: 'Simulador', summary: 'Reiniciar conversa de teste',
      querySchema: z.object({ phone: z.string().min(8).max(20) }),
      handler: async (context) => {
        ensureEnabled();
        const { tenantId } = actorOf(context);
        const whatsappNumber = previewNumberOf(context.query.phone);
        const session = await conversationsService.sessionForPhone({ tenantId, phone: whatsappNumber });
        if (session) {
          await database.update(advanceOrders).set({ conversationId: null })
            .where(and(eq(advanceOrders.tenantId, tenantId), eq(advanceOrders.conversationId, session.id)));
        }
        await database.execute(sql`DELETE FROM whatsapp_inbound_jobs WHERE conversation_key = ${conversationKeyOf({ companyId: tenantId, whatsappNumber })}`);
        await whatsapp.module.conversations.delete.execute({ companyId: tenantId, whatsappNumber });
        return { status: 204 };
      },
    }),
  ];
}
