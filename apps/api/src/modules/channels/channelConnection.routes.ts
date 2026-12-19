// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';

import { CHANNEL_SECRET_MAXIMUM_LENGTH } from './channelConnection.constant';
import { PORTAL_COMMISSION_KEYS, PORTAL_COMMISSION_MAXIMUM_BASIS_POINTS, PORTAL_MARKUP_MAXIMUM_BASIS_POINTS } from './channelPricing.constant';
import type { ChannelConnectionService } from './channelConnection.service';
import type { ChannelConnectionSummary } from './channelConnection.types';
import { buildChannelWebhookUrl } from './channelWebhook.routes';

const TAG = 'Portais';
const PATH = '/v1/channels/connection';
// The test and the connection call Beds24 with the company's credentials: keep them from being used as a probe.
const callLimiter = createRateLimiter({ limit: 10, windowMs: 60_000 });
const secretLimiter = createRateLimiter({ limit: 5, windowMs: 60_000 });
const NO_STORE_HEADERS = { 'cache-control': 'no-store' } as const;

const secretSchema = z.string().trim().min(1).max(CHANNEL_SECRET_MAXIMUM_LENGTH);
const propertyIdSchema = z.coerce.number().int().positive();
const credentialRule = (body: { readonly refreshToken?: string | undefined; readonly inviteCode?: string | undefined }): boolean => (body.refreshToken !== undefined) !== (body.inviteCode !== undefined);
const CREDENTIAL_MESSAGE = 'Informe o convite ou o refresh token da Beds24 (só um dos dois)';

const connectBodySchema = z.object({ propertyId: propertyIdSchema, refreshToken: secretSchema.optional(), inviteCode: secretSchema.optional() }).refine(credentialRule, { message: CREDENTIAL_MESSAGE, path: ['inviteCode'] });
// No body tests the stored credentials; a candidate needs the property too (and it is a refresh token: an invite code is single use and only `connect` may spend it).
const testBodySchema = z.object({ propertyId: propertyIdSchema.optional(), refreshToken: secretSchema.optional() }).refine((body) => (body.refreshToken === undefined) === (body.propertyId === undefined), { message: 'Informe a propriedade junto com o refresh token', path: ['propertyId'] });
const linksBodySchema = z.object({ links: z.array(z.object({ packageId: z.string().uuid(), externalRoomId: z.string().trim().min(1).max(40) })).max(200) });

const basisPointsSchema = (maximum: number) => z.number().int().min(0).max(maximum);
const pricingBodySchema = z.object({
  markupBasisPoints: basisPointsSchema(PORTAL_MARKUP_MAXIMUM_BASIS_POINTS),
  commissions: z.record(z.string(), basisPointsSchema(PORTAL_COMMISSION_MAXIMUM_BASIS_POINTS).nullable())
    .refine((commissions) => Object.keys(commissions).every((portal) => PORTAL_COMMISSION_KEYS.includes(portal)), { message: 'Portal desconhecido' }),
});

// The owner connects the company's Beds24 account; no route here ever returns the token or the webhook secret, only metadata (the secret appears once, when it is generated).
export function buildChannelConnectionRoutes({ connections, publicBaseUrl }: { readonly connections: ChannelConnectionService; readonly publicBaseUrl: string }): RouteDefinition[] {
  const permission = PERMISSION.COMPANY_MANAGE;
  const withWebhookUrl = <TSummary extends ChannelConnectionSummary>(summary: TSummary, companyId: string): TSummary | (TSummary & { readonly webhookUrl: string }) => (summary.isConfigured ? { ...summary, webhookUrl: buildChannelWebhookUrl({ publicBaseUrl, companyId }) } : summary);
  return [
    defineRoute({
      method: 'GET', path: PATH, auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Conexão com a Beds24, ligações e último envio (nunca devolve token nem segredo)',
      handler: async (context) => { const { tenantId } = actorOf(context); return { data: withWebhookUrl(await connections.getSummary(tenantId), tenantId) }; },
    }),
    defineRoute({
      method: 'PUT', path: PATH, auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Conectar a conta da Beds24 (propriedade e convite ou refresh token)', bodySchema: connectBodySchema,
      handler: async (context) => {
        const actor = actorOf(context);
        callLimiter.consume(actor.actorId);
        return { data: withWebhookUrl(await connections.connect({ ...actor, propertyId: context.body.propertyId, refreshToken: context.body.refreshToken, inviteCode: context.body.inviteCode }), actor.tenantId) };
      },
    }),
    defineRoute({
      method: 'POST', path: `${PATH}/test`, auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Testar a conexão guardada (ou um refresh token digitado) listando os quartos', bodySchema: testBodySchema,
      handler: async (context) => {
        const actor = actorOf(context);
        callLimiter.consume(actor.actorId);
        return { data: await connections.testConnection({ ...actor, propertyId: context.body.propertyId, refreshToken: context.body.refreshToken }) };
      },
    }),
    defineRoute({
      method: 'GET', path: '/v1/channels/rooms', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Quartos da conta da Beds24',
      handler: async (context) => {
        const actor = actorOf(context);
        callLimiter.consume(actor.actorId);
        return { data: await connections.listRooms(actor.tenantId) };
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/channels/rooms/from-units', auth: ROUTE_AUTH.STAFF, permission, tag: TAG,
      summary: 'Criar na Beds24 um quarto para cada unidade de hospedagem ainda sem quarto e ligar (as já ligadas ficam como estão)',
      handler: async (context) => {
        const actor = actorOf(context);
        callLimiter.consume(actor.actorId);
        const outcome = await connections.createRoomsForUnits(actor);
        return { data: { ...outcome, summary: withWebhookUrl(outcome.summary, actor.tenantId) } };
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/channels/rooms/content', auth: ROUTE_AUTH.STAFF, permission, tag: TAG,
      summary: 'Enviar à Beds24 os textos (descrição, comodidades, incluso, notas) das unidades de hospedagem já ligadas a um quarto',
      handler: async (context) => {
        const actor = actorOf(context);
        callLimiter.consume(actor.actorId);
        return { data: await connections.sendRoomContent(actor) };
      },
    }),
    defineRoute({
      method: 'PUT', path: '/v1/channels/links', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Ligar unidades a quartos da Beds24 (substitui as ligações)', bodySchema: linksBodySchema,
      handler: async (context) => { const actor = actorOf(context); return { data: withWebhookUrl(await connections.saveLinks({ ...actor, links: context.body.links }), actor.tenantId) }; },
    }),
    defineRoute({
      method: 'PUT', path: '/v1/channels/pricing', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Acréscimo nos preços dos portais (pontos-base) e tabela de comissões', bodySchema: pricingBodySchema,
      handler: async (context) => { const actor = actorOf(context); return { data: withWebhookUrl(await connections.savePortalPricing({ ...actor, markupBasisPoints: context.body.markupBasisPoints, commissions: context.body.commissions }), actor.tenantId) }; },
    }),
    defineRoute({
      method: 'POST', path: `${PATH}/webhook-secret`, auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Gerar um novo segredo do webhook (aparece só nesta resposta; substitui o anterior)',
      handler: async (context) => {
        const actor = actorOf(context);
        secretLimiter.consume(actor.actorId);
        const webhookSecret = await connections.generateWebhookSecret(actor);
        const summary = withWebhookUrl(await connections.getSummary(actor.tenantId), actor.tenantId);
        return { response: Response.json({ data: { ...summary, webhookSecret } }, { status: 201, headers: NO_STORE_HEADERS }) };
      },
    }),
    defineRoute({
      method: 'DELETE', path: PATH, auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Desconectar a Beds24 (apaga o token, o segredo e as ligações)',
      handler: async (context) => ({ data: await connections.remove(actorOf(context)) }),
    }),
  ];
}
