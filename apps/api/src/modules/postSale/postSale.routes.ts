// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, count, desc, eq } from 'drizzle-orm';
import { z } from 'zod';

import type { Database } from '@/infra/database/connection';
import { postSaleMessages, reservations } from '@/infra/database/schema';
import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import { actorOf } from '@/modules/staff/staff.routes';
import { AUDIT_ACTION, recordAudit } from '@/modules/staff/shared/audit';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { NotFoundError } from '@/shared/errors/AppError';

import { POST_SALE_MESSAGE_STATUS } from './postSale.constant';
import type { PostSaleService } from './postSale.service';
import { postSaleSettingsSchema, resolvePostSaleSettings } from './postSaleSettings';

const TAG = 'Pós-venda';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const optOutLimiter = createRateLimiter({ limit: 20, windowMs: 10 * 60_000 });
const listQuerySchema = z.object({
  status: z.enum(Object.values(POST_SALE_MESSAGE_STATUS) as [string, ...string[]]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  perPage: z.coerce.number().int().min(1).max(100).default(20),
});

type Dependencies = { readonly database: Database; readonly postSale: PostSaleService; readonly tenantsService: TenantsService };

export function buildPostSaleRoutes(dependencies: Dependencies): RouteDefinition[] {
  const { database, postSale, tenantsService } = dependencies;
  const permission = PERMISSION.BOT_MANAGE;
  return [
    defineRoute({ method: 'GET', path: '/v1/post-sale/settings', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Marcos do pós-venda: liga/desliga, dias e horário',
      handler: async (context) => ({ data: resolvePostSaleSettings(await tenantsService.getSiteSettings(actorOf(context).tenantId)) }) }),
    defineRoute({ method: 'PUT', path: '/v1/post-sale/settings', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Salvar os marcos do pós-venda', bodySchema: postSaleSettingsSchema,
      handler: async (context) => {
        const settings = await tenantsService.mutateSiteSettings({ ...actorOf(context), auditAction: AUDIT_ACTION.POST_SALE_SETTINGS_CHANGED, mutate: async (current) => ({ ...current, postSale: context.body }) });
        return { data: resolvePostSaleSettings(settings) };
      } }),
    defineRoute({ method: 'GET', path: '/v1/post-sale/messages', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.RESERVATIONS_MANAGE, tag: TAG, summary: 'Envios do pós-venda e a situação de cada um', querySchema: listQuerySchema,
      handler: async (context) => {
        const { tenantId } = actorOf(context);
        const where = and(eq(postSaleMessages.tenantId, tenantId), context.query.status ? eq(postSaleMessages.status, context.query.status) : undefined);
        const [rows, [total]] = await Promise.all([
          database.select({ id: postSaleMessages.id, milestone: postSaleMessages.milestone, status: postSaleMessages.status, reason: postSaleMessages.reason, scheduledFor: postSaleMessages.scheduledFor, sentAt: postSaleMessages.sentAt, reservationCode: reservations.code, guestName: reservations.guestName })
            .from(postSaleMessages).innerJoin(reservations, eq(reservations.id, postSaleMessages.reservationId)).where(where)
            .orderBy(desc(postSaleMessages.scheduledFor)).limit(context.query.perPage).offset((context.query.page - 1) * context.query.perPage),
          database.select({ value: count() }).from(postSaleMessages).where(where),
        ]);
        return { data: rows.map((row) => ({ ...row, guestFirstName: row.guestName.split(' ')[0] ?? '', guestName: undefined, scheduledFor: row.scheduledFor.toISOString(), sentAt: row.sentAt?.toISOString() ?? null })), pagination: { total: total?.value ?? 0, page: context.query.page, perPage: context.query.perPage } };
      } }),
    defineRoute({ method: 'POST', path: '/v1/post-sale/messages/:messageId/resend', auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Enviar de novo um marco do pós-venda',
      handler: async (context) => {
        const actor = actorOf(context);
        const messageId = context.params['messageId'] ?? '';
        if (!UUID_PATTERN.test(messageId)) throw new NotFoundError('Envio');
        await postSale.resend({ tenantId: actor.tenantId, messageId });
        await recordAudit({ executor: database, tenantId: actor.tenantId, actorId: actor.actorId, ip: actor.ip, action: AUDIT_ACTION.POST_SALE_MESSAGE_RESENT, targetKind: 'post_sale_message', targetId: messageId, metadata: {} });
        return { status: 204 };
      } }),
    defineRoute({ method: 'POST', path: '/v1/public/:slug/post-sale/opt-out', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Não receber mais as mensagens de pós-venda (link da mensagem)', bodySchema: z.object({ token: z.string().min(10).max(600) }),
      handler: async (context) => {
        optOutLimiter.consume(context.ip);
        if (!(await postSale.optOut({ token: context.body.token }))) throw new NotFoundError('Link');
        return { data: { isOptedOut: true } };
      } }),
  ];
}
